import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/BackHeader';
import { LinkButton } from '@/components/Button';
import { ChevronRightIcon } from '@/components/Icons';
import { Text } from '@/components/Text';
import { colors, MAX_APP_WIDTH, radius } from '@/constants/theme';
import {
  classStatsErrorMessage,
  fetchClassData,
  PERIODS,
  summarize,
  type ClassData,
  type CountRow,
  type Period,
  type TrendBar,
} from '@/features/homeroom/classStats';
import { recordDate } from '@/features/observation/format';
import { toStudentParams } from '@/features/students/student';
import { usePreventCapture } from '@/features/students/usePreventCapture';
import { useAsync } from '@/lib/useAsync';

const GUTTER = 20;

/**
 * 담임 반 관찰 통계. 홈의 '내 반'에서 들어온다(담임 배정이 있을 때만 보인다).
 * 다른 선생님이 쓴 기록도 함께 센다. 작성자는 서버가 주지 않아 보이지 않는다.
 */
export default function HomeroomStatsScreen() {
  // 학생 이름이 보이는 화면이라 캡처를 막는다
  usePreventCapture('homeroom-stats');
  const params = useLocalSearchParams<{ grade: string; classNo: string }>();
  const grade = Number(params.grade);
  const classNo = Number(params.classNo);
  const valid = grade > 0 && classNo > 0;

  const loaded = useAsync(
    valid ? `homeroom-stats:${grade}:${classNo}` : null,
    () => fetchClassData(grade, classNo),
    classStatsErrorMessage,
  );
  const [period, setPeriod] = useState<Period>('4w');

  let body;
  if (!valid) {
    body = <Message text="반 정보를 알 수 없어요. 홈에서 다시 열어주세요." />;
  } else if (loaded.state === 'ready') {
    body = (
      <ScrollView
        contentContainerStyle={styles.body}
        refreshControl={
          <RefreshControl refreshing={loaded.refreshing} onRefresh={loaded.reload} tintColor={colors.primary} />
        }
      >
        <PeriodTabs value={period} onChange={setPeriod} />
        <StatsBody data={loaded.data} period={period} />
      </ScrollView>
    );
  } else if (loaded.state === 'error') {
    body = <Message text={loaded.message} onRetry={loaded.reload} />;
  } else {
    body = (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} />
        <Text style={styles.loadingText}>반 학생들의 기록을 모으고 있어요</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.frame}>
        <BackHeader title="우리 반 통계" subtitle={valid ? `${grade}학년 ${classNo}반` : ' '} />
        {body}
      </View>
    </SafeAreaView>
  );
}

function Message({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return (
    <View style={styles.center}>
      <Text style={styles.message}>{text}</Text>
      {onRetry && <LinkButton label="다시 불러오기" onPress={onRetry} />}
    </View>
  );
}

function PeriodTabs({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  return (
    <View style={styles.tabs} accessibilityRole="tablist">
      {PERIODS.map((p) => {
        const on = p.code === value;
        return (
          <Pressable
            key={p.code}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(p.code)}
            style={[styles.tab, on && styles.tabOn]}
          >
            <Text style={[styles.tabLabel, on && styles.tabLabelOn]}>{p.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function StatsBody({ data, period }: { data: ClassData; period: Period }) {
  const s = useMemo(() => summarize(data, period), [data, period]);
  const [showUnobserved, setShowUnobserved] = useState(false);

  return (
    <>
      <View style={styles.tiles}>
        <Tile label="관찰 기록" value={`${s.records}건`} />
        <Tile label="기록된 학생" value={`${s.observedStudents}명`} sub={`/ ${s.countedStudents}명`} />
        <Tile label="강도 '강'" value={`${s.highRecords}건`} tone={s.highRecords > 0 ? 'alert' : undefined} />
      </View>

      {data.missing.length > 0 && (
        <Text style={styles.warn}>
          {data.missing.length}명은 기록을 불러오지 못해 통계에서 빠졌어요. 아래로 당겨 다시 불러올 수 있어요.
        </Text>
      )}

      <Section title={period === '4w' ? '주별 기록' : '월별 기록'}>
        <Trend bars={s.trend} />
      </Section>

      <Section title="영역별 기록" hint="한 기록에 여러 영역이 있으면 영역마다 셉니다">
        <Bars rows={s.areas} color={colors.primary} />
      </Section>

      {s.topItems.length > 0 && (
        <Section title="많이 관찰된 항목">
          <Bars rows={s.topItems} color={colors.blue} showCode />
        </Section>
      )}

      {s.strengths.length > 0 && (
        <Section title="강점" hint={`강점이 함께 기록된 기록 ${s.strengthRecords}건`}>
          <Bars rows={s.strengths} color={colors.limeLine} showCode />
        </Section>
      )}

      <Section title="학생별 기록" hint="'강' 기록이 많은 학생부터">
        {s.students.length === 0 ? (
          <Text style={styles.empty}>이 기간에 기록된 학생이 없어요.</Text>
        ) : (
          <View style={styles.card}>
            {s.students.map((row, i) => (
              <Pressable
                key={row.student.id}
                accessibilityRole="button"
                accessibilityLabel={`${row.student.number}번 ${row.student.name}, 기록 ${row.count}건${row.high ? `, 강 ${row.high}건` : ''}. 지원 기록 열기`}
                onPress={() =>
                  router.push({
                    pathname: '/support/[studentId]',
                    params: toStudentParams({
                      id: row.student.id,
                      name: row.student.name,
                      grade: data.grade,
                      classNo: data.classNo,
                      number: row.student.number,
                    }),
                  })
                }
                style={({ pressed }) => [styles.studentRow, i > 0 && styles.rowLine, pressed && styles.pressed]}
              >
                <Text style={styles.studentNo}>{row.student.number}</Text>
                <View style={styles.flex}>
                  <Text style={styles.studentName}>{row.student.name}</Text>
                  <Text style={styles.studentMeta}>
                    {[row.topArea && `주로 ${row.topArea}`, row.last && `마지막 ${recordDate(row.last.toISOString())}`]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
                {row.high > 0 && (
                  <View style={styles.highTag}>
                    <Text style={styles.highTagText}>강 {row.high}</Text>
                  </View>
                )}
                <Text style={styles.studentCount}>{row.count}건</Text>
                <ChevronRightIcon color={colors.ink4} />
              </Pressable>
            ))}
          </View>
        )}
      </Section>

      {s.unobserved.length > 0 && (
        <Section title={`기록이 없는 학생 ${s.unobserved.length}명`} hint="눈여겨볼 기회가 없었던 학생일 수 있어요">
          {showUnobserved ? (
            <Text style={styles.unobserved}>
              {s.unobserved.map((st) => `${st.number} ${st.name}`).join(', ')}
            </Text>
          ) : (
            <LinkButton label="이름 보기" onPress={() => setShowUnobserved(true)} />
          )}
        </Section>
      )}

      <Text style={styles.footnote}>
        다른 선생님이 쓴 기록도 함께 셉니다. 작성자는 보이지 않아요.{'\n'}
        이 화면을 열면 반 학생들의 기록 열람이 학교 감사 기록에 남아요.{'\n'}
        {`${recordDate(data.loadedAt.toISOString())} ${data.loadedAt.getHours()}시 ${String(data.loadedAt.getMinutes()).padStart(2, '0')}분 기준`}
      </Text>
    </>
  );
}

function Tile({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'alert' }) {
  return (
    <View style={styles.tile} accessible accessibilityLabel={`${label} ${value}${sub ? ` ${sub}` : ''}`}>
      <Text style={styles.tileLabel}>{label}</Text>
      <Text style={[styles.tileValue, tone === 'alert' && styles.tileAlert]}>
        {value}
        {sub ? <Text style={styles.tileSub}> {sub}</Text> : null}
      </Text>
    </View>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        {title}
      </Text>
      {hint && <Text style={styles.sectionHint}>{hint}</Text>}
      {children}
    </View>
  );
}

function Bars({ rows, color, showCode }: { rows: CountRow[]; color: string; showCode?: boolean }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <View style={styles.card}>
      {rows.map((r) => (
        <View key={r.code} style={styles.barRow} accessible accessibilityLabel={`${r.label} ${r.count}건`}>
          <Text style={styles.barLabel} numberOfLines={1}>
            {showCode ? <Text style={styles.barCode}>{r.code} </Text> : null}
            {r.label}
          </Text>
          <View style={styles.barTrack}>
            {r.count > 0 && <View style={[styles.barFill, { width: `${(r.count / max) * 100}%`, backgroundColor: color }]} />}
          </View>
          <Text style={styles.barCount}>{r.count}</Text>
        </View>
      ))}
    </View>
  );
}

const TREND_HEIGHT = 96;

function Trend({ bars }: { bars: TrendBar[] }) {
  const max = Math.max(1, ...bars.map((b) => b.count));
  return (
    <View style={[styles.card, styles.trend]}>
      {bars.map((b) => (
        <View key={b.label} style={styles.trendCol} accessible accessibilityLabel={`${b.label} ${b.count}건`}>
          <Text style={styles.trendCount}>{b.count}</Text>
          <View style={styles.trendTrack}>
            <View
              style={[
                styles.trendFill,
                { height: Math.max(b.count > 0 ? 3 : 0, (b.count / max) * TREND_HEIGHT) },
                b.current ? styles.trendCurrent : null,
              ]}
            />
          </View>
          <Text style={[styles.trendLabel, b.current && styles.trendLabelCurrent]} numberOfLines={1}>
            {b.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface, alignItems: 'center' },
  frame: { flex: 1, width: '100%', maxWidth: MAX_APP_WIDTH, backgroundColor: colors.bg },
  flex: { flex: 1 },
  body: { paddingHorizontal: GUTTER, paddingTop: 16, paddingBottom: 40 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 32 },
  loadingText: { fontSize: 13, color: colors.ink3 },
  message: { fontSize: 14, lineHeight: 21, color: colors.ink2, textAlign: 'center' },
  pressed: { opacity: 0.6 },

  tabs: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: radius.lg,
    backgroundColor: colors.track,
  },
  tab: { flex: 1, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md },
  tabOn: { backgroundColor: colors.surface },
  tabLabel: { fontSize: 14, color: colors.ink2 },
  tabLabelOn: { fontWeight: '700', color: colors.ink },

  tiles: { flexDirection: 'row', gap: 8, marginTop: 16 },
  tile: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  tileLabel: { fontSize: 12, color: colors.ink3 },
  tileValue: { fontSize: 20, fontWeight: '700', marginTop: 4, letterSpacing: -0.5 },
  tileSub: { fontSize: 12, fontWeight: '400', color: colors.ink3 },
  tileAlert: { color: colors.crisis },
  warn: { marginTop: 10, fontSize: 12.5, lineHeight: 18, color: colors.orangeInk },

  section: { marginTop: 24 },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  sectionHint: { fontSize: 12, color: colors.ink3, marginTop: 2 },
  card: {
    marginTop: 10,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  empty: { marginTop: 10, fontSize: 13, color: colors.ink3 },

  barRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  barLabel: { width: 112, fontSize: 13, color: colors.ink2 },
  barCode: { fontSize: 11.5, color: colors.ink3 },
  barTrack: { flex: 1, height: 10, borderRadius: 5, backgroundColor: colors.bg, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 5 },
  barCount: { width: 28, textAlign: 'right', fontSize: 13, fontWeight: '600' },

  trend: { flexDirection: 'row', gap: 6, paddingVertical: 12 },
  trendCol: { flex: 1, alignItems: 'center' },
  trendCount: { fontSize: 12, fontWeight: '600', color: colors.ink2 },
  trendTrack: { height: TREND_HEIGHT, width: '70%', maxWidth: 32, justifyContent: 'flex-end', marginTop: 4 },
  trendFill: { width: '100%', borderRadius: 4, backgroundColor: colors.primarySoft },
  trendCurrent: { backgroundColor: colors.primary },
  trendLabel: { fontSize: 11, color: colors.ink3, marginTop: 6 },
  trendLabelCurrent: { color: colors.primary, fontWeight: '700' },

  studentRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11 },
  rowLine: { borderTopWidth: 1, borderTopColor: colors.line },
  studentNo: { width: 22, fontSize: 13, color: colors.ink3, textAlign: 'right' },
  studentName: { fontSize: 14.5, fontWeight: '600' },
  studentMeta: { fontSize: 12, color: colors.ink3, marginTop: 2 },
  highTag: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: colors.crisisSoft },
  highTagText: { fontSize: 11.5, fontWeight: '700', color: colors.crisis },
  studentCount: { fontSize: 13.5, fontWeight: '600', minWidth: 30, textAlign: 'right' },

  unobserved: { marginTop: 10, fontSize: 13, lineHeight: 21, color: colors.ink2 },
  footnote: { marginTop: 28, fontSize: 11.5, lineHeight: 18, color: colors.ink3 },
});
