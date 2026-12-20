import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/BackHeader';
import { LinkButton } from '@/components/Button';
import { Text } from '@/components/Text';
import { colors, MAX_APP_WIDTH, radius } from '@/constants/theme';
import { logout } from '@/features/auth/api';
import { useAuth } from '@/features/auth/AuthContext';
import {
  educationStatsErrorMessage,
  fetchEducationStats,
  fetchManagedSchools,
  PERIODS,
  type ManagedSchool,
  type ObservationStats,
  type Period,
} from '@/features/education/stats';
import { AREAS, STRENGTH } from '@/features/observation/catalog';
import { useAsync } from '@/lib/useAsync';

const GUTTER = 20;

/**
 * 교육청 관리자 관찰 통계. 교육청 계정은 패스키로 로그인하면 바로 여기로 온다(하단 탭 없음).
 * 관할 학교 하나 또는 전체를 고르고 기간별 기록 수를 본다. 학생 이름·기록 내용은 서버가 주지 않는다.
 */
export default function EducationStatsScreen() {
  const { loginId, setLoginId } = useAuth();
  const schools = useAsync('education-schools', fetchManagedSchools, educationStatsErrorMessage);
  const [schoolId, setSchoolId] = useState<string | null>(null);
  const [period, setPeriod] = useState<Period>('4w');
  const hasSchools = schools.state === 'ready' && schools.data.length > 0;
  const stats = useAsync(
    hasSchools ? `education-stats:${schoolId ?? 'all'}:${period}` : null,
    () => fetchEducationStats(schoolId, period),
    educationStatsErrorMessage,
  );
  const [leaving, setLeaving] = useState(false);

  const signOut = async () => {
    if (leaving) return;
    setLeaving(true);
    try {
      await logout();
    } catch {
      // 서버 세션이 이미 끝났어도 앱에서는 로그아웃한다
    }
    setLoginId(null);
    router.replace('/');
  };

  let body: ReactNode;
  if (schools.state === 'error') {
    body = <Message text={schools.message} onRetry={schools.reload} />;
  } else if (schools.state !== 'ready') {
    body = <Loading />;
  } else if (schools.data.length === 0) {
    body = (
      <Message text="아직 관할 학교가 없어요. 학맞통 웹의 교육청 관리 화면에서 학교를 등록하면 여기에서 통계를 볼 수 있어요." />
    );
  } else {
    const reload = () => {
      schools.reload();
      stats.reload();
    };
    body = (
      <ScrollView
        contentContainerStyle={styles.body}
        refreshControl={
          <RefreshControl
            refreshing={stats.state === 'ready' && stats.refreshing}
            onRefresh={reload}
            tintColor={colors.primary}
          />
        }
      >
        <SchoolPicker schools={schools.data} value={schoolId} onChange={setSchoolId} />
        <PeriodTabs value={period} onChange={setPeriod} />
        {stats.state === 'ready' ? (
          <StatsBody data={stats.data} showGroups={schoolId == null && schools.data.length > 1} />
        ) : stats.state === 'error' ? (
          <View style={styles.inline}>
            <Text style={styles.message}>{stats.message}</Text>
            <LinkButton label="다시 불러오기" onPress={stats.reload} />
          </View>
        ) : (
          <View style={styles.inline}>
            <ActivityIndicator color={colors.primary} />
          </View>
        )}
      </ScrollView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.frame}>
        <BackHeader
          title="관할 학교 관찰 통계"
          subtitle={loginId ? `${loginId} 교육청 관리자` : '교육청 관리자'}
          showBack={false}
          right={
            <Pressable
              accessibilityRole="button"
              onPress={() => void signOut()}
              hitSlop={8}
              style={({ pressed }) => [styles.signOut, pressed && styles.pressed]}
            >
              <Text style={styles.signOutLabel}>{leaving ? '로그아웃 중…' : '로그아웃'}</Text>
            </Pressable>
          }
        />
        {body}
      </View>
    </SafeAreaView>
  );
}

function Loading() {
  return (
    <View style={styles.center}>
      <ActivityIndicator color={colors.primary} />
    </View>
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

function SchoolPicker({
  schools,
  value,
  onChange,
}: {
  schools: ManagedSchool[];
  value: string | null;
  onChange: (id: string | null) => void;
}) {
  const options = [{ school_id: null as string | null, name: `관할 전체 ${schools.length}곳` }, ...schools];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
      {options.map((s) => {
        const on = s.school_id === value;
        return (
          <Pressable
            key={s.school_id ?? 'all'}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(s.school_id)}
            style={[styles.chip, on && styles.chipOn]}
          >
            <Text style={[styles.chipLabel, on && styles.chipLabelOn]} numberOfLines={1}>
              {s.name}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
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

type Row = { key: string; label: string; count: number };

const areaName = (code: string) => [...AREAS, STRENGTH].find((a) => a.code === code)?.name ?? code;

/** "2026-12-14" → 주: "12/14", 월: "12월" */
function seriesLabel(start: string, bucket: 'week' | 'month') {
  const [, m, d] = start.split('-').map(Number);
  return bucket === 'week' ? `${m}/${d}` : `${m}월`;
}

function StatsBody({ data, showGroups }: { data: ObservationStats; showGroups: boolean }) {
  const domains: Row[] = data.domains.map((d) => ({ key: d.code, label: areaName(d.code), count: d.record_count }));
  const items: Row[] = data.domains
    .flatMap((d) => d.items)
    .filter((i) => i.record_count > 0)
    .sort((a, b) => b.record_count - a.record_count || a.code.localeCompare(b.code))
    .slice(0, 5)
    .map((i) => ({ key: i.code, label: i.code, count: i.record_count }));
  const strengths: Row[] = data.strengths
    .filter((s) => s.record_count > 0)
    .map((s) => ({ key: s.code, label: s.code, count: s.record_count }));
  const groups = [...data.groups].sort((a, b) => b.record_count - a.record_count);
  const to = new Date(`${data.period.to}T00:00:00`);
  to.setDate(to.getDate() - 1);
  const range = `${data.period.from.replaceAll('-', '.')} ~ ${to.getFullYear()}.${String(to.getMonth() + 1).padStart(2, '0')}.${String(to.getDate()).padStart(2, '0')}`;

  return (
    <>
      <Text style={styles.range}>{range}</Text>
      <View style={styles.tiles}>
        <Tile label="관찰 기록" value={`${data.totals.record_count}건`} />
        <Tile label="기록된 학생" value={`${data.totals.student_count}명`} />
      </View>

      {data.series.length > 0 && (
        <Section title={data.period.bucket === 'week' ? '주별 기록' : '월별 기록'}>
          <Trend
            bars={data.series.map((p) => ({
              key: p.start,
              label: seriesLabel(p.start, data.period.bucket),
              count: p.record_count,
            }))}
          />
        </Section>
      )}

      <Section title="영역별 기록" hint="여러 영역을 고른 기록은 영역마다 셉니다">
        <Bars rows={domains} color={colors.primary} />
      </Section>

      {items.length > 0 && (
        <Section title="많이 관찰된 항목" hint="항목 이름은 학교급마다 달라 코드로 보여요">
          <Bars rows={items} color={colors.blue} />
        </Section>
      )}

      {strengths.length > 0 && (
        <Section title="강점">
          <Bars rows={strengths} color={colors.blue} />
        </Section>
      )}

      {showGroups && groups.length > 0 && (
        <Section title="학교별 기록">
          <View style={styles.card}>
            {groups.map((g, i) => (
              <View
                key={g.school_id ?? i}
                style={[styles.groupRow, i > 0 && styles.rowLine]}
                accessible
                accessibilityLabel={`${g.school_name ?? '학교'}, 기록 ${g.record_count}건, 학생 ${g.student_count}명`}
              >
                <Text style={styles.groupName} numberOfLines={1}>
                  {g.school_name ?? '이름 없는 학교'}
                </Text>
                <Text style={styles.groupMeta}>학생 {g.student_count}명</Text>
                <Text style={styles.groupCount}>{g.record_count}건</Text>
              </View>
            ))}
          </View>
        </Section>
      )}

      <Text style={styles.footnote}>
        학생 이름과 기록 내용은 보이지 않고 건수만 보여요. 같은 학교·기간을 웹 교육청 통계와 비교할 수 있어요.
      </Text>
    </>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.tile} accessible accessibilityLabel={`${label} ${value}`}>
      <Text style={styles.tileLabel}>{label}</Text>
      <Text style={styles.tileValue}>{value}</Text>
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

function Bars({ rows, color }: { rows: Row[]; color: string }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <View style={styles.card}>
      {rows.map((r) => (
        <View key={r.key} style={styles.barRow} accessible accessibilityLabel={`${r.label} ${r.count}건`}>
          <Text style={styles.barLabel} numberOfLines={1}>
            {r.label}
          </Text>
          <View style={styles.barTrack}>
            {r.count > 0 && (
              <View style={[styles.barFill, { width: `${(r.count / max) * 100}%`, backgroundColor: color }]} />
            )}
          </View>
          <Text style={styles.barCount}>{r.count}</Text>
        </View>
      ))}
    </View>
  );
}

const TREND_HEIGHT = 96;

function Trend({ bars }: { bars: Row[] }) {
  const max = Math.max(1, ...bars.map((b) => b.count));
  return (
    <View style={[styles.card, styles.trend]}>
      {bars.map((b, i) => {
        const current = i === bars.length - 1;
        return (
          <View key={b.key} style={styles.trendCol} accessible accessibilityLabel={`${b.label} ${b.count}건`}>
            <Text style={styles.trendCount}>{b.count}</Text>
            <View style={styles.trendTrack}>
              <View
                style={[
                  styles.trendFill,
                  { height: Math.max(b.count > 0 ? 3 : 0, (b.count / max) * TREND_HEIGHT) },
                  current ? styles.trendCurrent : null,
                ]}
              />
            </View>
            <Text style={[styles.trendLabel, current && styles.trendLabelCurrent]} numberOfLines={1}>
              {b.label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface, alignItems: 'center' },
  frame: { flex: 1, width: '100%', maxWidth: MAX_APP_WIDTH, backgroundColor: colors.bg },
  body: { paddingHorizontal: GUTTER, paddingTop: 12, paddingBottom: 40 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 32 },
  inline: { alignItems: 'center', gap: 12, paddingVertical: 40 },
  message: { fontSize: 14, lineHeight: 21, color: colors.ink2, textAlign: 'center' },
  pressed: { opacity: 0.6 },

  signOut: { paddingVertical: 8, paddingHorizontal: 4 },
  signOutLabel: { fontSize: 13.5, fontWeight: '600', color: colors.ink2 },

  chips: { gap: 6, paddingBottom: 12 },
  chip: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    justifyContent: 'center',
    maxWidth: 220,
  },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipLabel: { fontSize: 13.5, color: colors.ink2 },
  chipLabelOn: { color: '#fff', fontWeight: '700' },

  tabs: { flexDirection: 'row', padding: 3, borderRadius: radius.lg, backgroundColor: colors.track },
  tab: { flex: 1, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md },
  tabOn: { backgroundColor: colors.surface },
  tabLabel: { fontSize: 14, color: colors.ink2 },
  tabLabelOn: { fontWeight: '700', color: colors.ink },

  range: { marginTop: 14, fontSize: 12, color: colors.ink3 },
  tiles: { flexDirection: 'row', gap: 8, marginTop: 8 },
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

  barRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  barLabel: { width: 72, fontSize: 13, color: colors.ink2 },
  barTrack: { flex: 1, height: 10, borderRadius: 5, backgroundColor: colors.bg, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 5 },
  barCount: { width: 36, textAlign: 'right', fontSize: 13, fontWeight: '600' },

  trend: { flexDirection: 'row', gap: 4, paddingVertical: 12 },
  trendCol: { flex: 1, alignItems: 'center' },
  trendCount: { fontSize: 12, fontWeight: '600', color: colors.ink2 },
  trendTrack: { height: TREND_HEIGHT, width: '70%', maxWidth: 32, justifyContent: 'flex-end', marginTop: 4 },
  trendFill: { width: '100%', borderRadius: 4, backgroundColor: colors.primarySoft },
  trendCurrent: { backgroundColor: colors.primary },
  trendLabel: { fontSize: 11, color: colors.ink3, marginTop: 6 },
  trendLabelCurrent: { color: colors.primary, fontWeight: '700' },

  groupRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11 },
  rowLine: { borderTopWidth: 1, borderTopColor: colors.line },
  groupName: { flex: 1, fontSize: 14.5, fontWeight: '600' },
  groupMeta: { fontSize: 12, color: colors.ink3 },
  groupCount: { fontSize: 13.5, fontWeight: '600', minWidth: 44, textAlign: 'right' },

  footnote: { marginTop: 28, fontSize: 11.5, lineHeight: 18, color: colors.ink3 },
});
