import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LinkButton } from '@/components/Button';
import { BellIcon, CheckIcon } from '@/components/Icons';
import { Text } from '@/components/Text';
import { colors, MAX_APP_WIDTH, radius } from '@/constants/theme';
import { crisisErrorMessage, fetchCrisisAlert, RECIPIENTS_LABEL, type CrisisRecipient } from '@/features/crisis/api';
import { useAsync } from '@/lib/useAsync';

const call = (n: string) => Linking.openURL(`tel:${n}`).catch(() => undefined);

/** 알림을 마치면 학생 찾기·위기 신호 화면을 모두 닫고 홈으로 돌아간다 */
const goHome = () => router.dismissTo('/home');

/**
 * 6. 위기 알림 후 기록자 안내.
 * 보낸 사람이 볼 수 있는 학교 업무 연락처 API 가 없어 상담교사 전화 버튼은 두지 않는다.
 */
export default function CrisisSentScreen() {
  const { alertId, code, label, name } = useLocalSearchParams<{
    alertId: string;
    code?: string;
    label?: string;
    name?: string;
  }>();
  const status = useAsync(
    `crisis-alert:${alertId}`,
    () => fetchCrisisAlert(alertId),
    (e) => crisisErrorMessage(e, '알림 상태를 불러오지 못했어요.'),
  );

  if (status.state !== 'ready') {
    return (
      <View style={styles.outer}>
        <SafeAreaView style={[styles.frame, styles.center]}>
          {status.state === 'error' ? (
            <>
              <Text style={styles.error}>{status.message}</Text>
              <LinkButton label="다시 불러오기" onPress={status.reload} />
              <LinkButton label="닫기" onPress={goHome} />
            </>
          ) : (
            <ActivityIndicator color={colors.crisis} />
          )}
        </SafeAreaView>
      </View>
    );
  }

  const s = status.data;
  // 서버는 접수만 알려준다. 담당자의 푸시 수신·확인 여부는 알 수 없으므로 '전달·확인'으로 표시하지 않는다.
  const noRecipients = s.routing_warning === 'NO_RECIPIENTS';

  return (
    <View style={styles.outer}>
      <SafeAreaView style={styles.frame} edges={['top', 'bottom']}>
        <ScrollView style={styles.flex} contentContainerStyle={styles.scroll}>
          <View style={styles.top}>
            <View style={styles.head}>
              <View style={styles.bell}>
                <BellIcon />
              </View>
              <View style={styles.flex}>
                <Text style={styles.title} accessibilityRole="header">
                  위기 신호를 접수했어요
                </Text>
                <Text style={styles.sub}>
                  {[code && label ? `${code} ${label}` : null, name].filter(Boolean).join(' · ')}
                </Text>
              </View>
            </View>

            {noRecipients ? (
              <View style={styles.warn}>
                <Text style={styles.warnText}>
                  받을 담당자가 아직 설정되지 않았어요. 교감이나 전문상담교사에게 직접 알려주세요.
                </Text>
              </View>
            ) : s.recipients.length > 0 ? (
              s.recipients.map((r, i) => <RecipientRow key={i} recipient={r} />)
            ) : (
              s.recipient_count != null && (
                <View style={styles.recipient}>
                  <Text style={styles.recipientName}>
                    {RECIPIENTS_LABEL} {s.recipient_count}명
                  </Text>
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>확인 전</Text>
                  </View>
                </View>
              )
            )}

            {!noRecipients && (
              <>
                <Text style={styles.note}>
                  담당자가 알림을 받았는지, 확인했는지는 이 화면에서 알 수 없어요.
                </Text>
                <Text style={styles.note}>
                  {s.escalate_after_minutes}분 안에 아무도 확인하지 않으면 학교 관리자에게도 넘어가요.
                </Text>
              </>
            )}
          </View>

          <View style={styles.guide}>
            <Text style={styles.guideTitle}>지금 해주세요</Text>
            {s.guidance.map((g) => (
              <View key={g} style={styles.guideCard}>
                <CheckIcon size={16} color={colors.primary} />
                <Text style={styles.guideText}>{g}</Text>
              </View>
            ))}
            <Text style={styles.emergency}>
              위급하면{' '}
              {s.emergency_contacts.emergency.map((n, i) => (
                <Text key={n}>
                  {i > 0 && '·'}
                  <Text style={styles.tel} accessibilityRole="link" onPress={() => call(n)}>
                    {n}
                  </Text>
                </Text>
              ))}
              , 자살예방 상담은{' '}
              <Text
                style={styles.tel}
                accessibilityRole="link"
                onPress={() => call(s.emergency_contacts.suicide_prevention)}
              >
                {s.emergency_contacts.suicide_prevention}
              </Text>
              로 바로 연결할 수 있어요.
            </Text>
          </View>
        </ScrollView>

        <View style={styles.footer}>
          <Pressable
            accessibilityRole="button"
            onPress={goHome}
            style={({ pressed }) => [styles.closeBtn, pressed && styles.closePressed]}
          >
            <Text style={styles.closeLabel}>닫기</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </View>
  );
}

function RecipientRow({ recipient }: { recipient: CrisisRecipient }) {
  const done = recipient.acknowledgement === 'ACKNOWLEDGED';
  const name = recipient.duties.map((d) => d.label).join(' · ') || '담당자';
  return (
    <View style={styles.recipient} accessible accessibilityLabel={`${name}, ${done ? '확인함' : '확인 대기'}`}>
      <Text style={styles.recipientName}>{name}</Text>
      <View style={[styles.badge, done && styles.badgeDone]}>
        <Text style={[styles.badgeText, done && styles.badgeTextDone]}>{done ? '확인함' : '확인 대기'}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: { flex: 1, alignItems: 'center', backgroundColor: colors.surface },
  frame: { flex: 1, width: '100%', maxWidth: MAX_APP_WIDTH, backgroundColor: colors.bg },
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  scroll: { flexGrow: 1 },
  error: { fontSize: 13, color: colors.danger, textAlign: 'center' },

  top: { backgroundColor: colors.surface, padding: 20, paddingBottom: 16, gap: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 },
  bell: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.crisis,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 19, fontWeight: '700' },
  sub: { fontSize: 12.5, color: colors.ink2, marginTop: 2 },

  recipient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.bg,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    height: 40,
  },
  recipientName: { fontSize: 13.5, fontWeight: '700' },
  badge: { backgroundColor: colors.orangeSoft, borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 4 },
  badgeDone: { backgroundColor: colors.primarySoft },
  badgeText: { fontSize: 11.5, color: colors.orangeInk, fontWeight: '600' },
  badgeTextDone: { color: colors.primaryInk },

  warn: { backgroundColor: colors.crisisSoft, borderRadius: radius.md, padding: 12 },
  warnText: { fontSize: 13, lineHeight: 19, color: colors.crisis, fontWeight: '600' },
  note: { fontSize: 11.5, color: colors.ink2, lineHeight: 17 },

  guide: { padding: 18, paddingTop: 16, gap: 10, borderTopWidth: 1, borderTopColor: colors.line },
  guideTitle: { fontSize: 15, fontWeight: '700', marginBottom: 2 },
  guideCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.lg,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  guideText: { flex: 1, fontSize: 13.5, lineHeight: 20, marginTop: -2 },
  emergency: { fontSize: 11.5, lineHeight: 17, color: colors.ink2 },
  tel: { color: colors.primary, fontWeight: '700', textDecorationLine: 'underline' },

  footer: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 14,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  closeBtn: {
    flex: 1,
    height: 50,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closePressed: { backgroundColor: colors.bg },
  closeLabel: { fontSize: 14.5, fontWeight: '600' },
});
