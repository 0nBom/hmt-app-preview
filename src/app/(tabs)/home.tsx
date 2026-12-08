import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppHeader } from '@/components/AppHeader';
import { LinkButton } from '@/components/Button';
import {
  AlertIcon,
  BellIcon,
  CheckIcon,
  ChevronRightIcon,
  ClockIcon,
  FaceFindIcon,
  PhoneIcon,
  SearchIcon,
  UserIcon,
} from '@/components/Icons';
import { Text } from '@/components/Text';
import { colors, MAX_APP_WIDTH, radius } from '@/constants/theme';
import { fetchCrisisContact } from '@/features/crisis/api';
import { fetchReceivedAlerts, fetchUnreadCount } from '@/features/crisis/received';
import { MY_CLASSES, STAFF_NAME } from '@/features/home/data';
import { recentStudents } from '@/features/home/recentStudents';
import { fetchMyConvocations, isUpcoming } from '@/features/meetings/api';
import { fetchMeetingUnreadCount } from '@/features/meetings/notifications';
import { meetingTime } from '@/features/meetings/format';
import {
  type NotificationKind,
  sendTestNotification,
  usePushPermission,
  useReloadOnNotification,
} from '@/features/notifications/push';
import { fetchMyObservations } from '@/features/observation/api';
import { openRecord } from '@/features/record/openRecord';
import { homeroomOf } from '@/features/auth/api';
import { useAuth } from '@/features/auth/AuthContext';
import { getDuties } from '@/constants/duties';
import { STUDENT_PHOTOS_AVAILABLE } from '@/features/students/api';
import { toStudentParams } from '@/features/students/student';
import { isApiConfigured } from '@/lib/api/client';
import { useAsync } from '@/lib/useAsync';
import { useTabBarSpace } from '@/lib/useTabBarSpace';

const GUTTER = 20;

// 사진을 줄 수 없으면 사진으로 찾으라고 안내하지 않는다
const FIND_TITLE = STUDENT_PHOTOS_AVAILABLE ? '얼굴 보고 찾아서 기록' : '반에서 찾아서 기록';
const FIND_DESC = STUDENT_PHOTOS_AVAILABLE ? '이름을 몰라도 체육복 색과 사진으로' : '이름을 몰라도 체육복 색과 번호로';

/** 홈: 학생 찾기 · 위기 신호 알리기 · 최근 기록 */
export default function HomeScreen() {
  const tabBarSpace = useTabBarSpace();
  const { loginId, me } = useAuth();
  // 서버 모드에서 아이디를 다시 읽는 동안은 시연용 자리 표시 이름을 보이지 않는다
  const staffName = loginId ?? (isApiConfigured ? '' : STAFF_NAME);
  // 겸직이면 직무를 모두 보여 준다. 서버가 내려 준 유효한 직무만 쓴다
  const dutyNames = me ? getDuties(me.duty_codes).map((d) => d.name).join(', ') : '';
  // 담임 반 바로가기는 서버의 유효한 HOMEROOM 배정(학년·반)이 있을 때만. 시연 모드는 시연용 반을 쓴다
  const homeroom = homeroomOf(me);
  const myClasses: readonly string[] = isApiConfigured
    ? homeroom
      ? [`${homeroom.grade}학년 ${homeroom.classNo}반`]
      : []
    : MY_CLASSES;

  // 내 기록에서 최근 학생을 고른다. 기록하고 홈으로 돌아올 때마다 새로 불러온다.
  const mine = useAsync('my-observations', () => fetchMyObservations(), () => '');
  const { reload } = mine;
  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      reload();
    }, [reload]),
  );
  const recent = mine.state === 'ready' ? recentStudents(mine.data.observations) : [];

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.frame}>
        <AppHeader />
        <SavedNotice />
        <ScrollView
          // iOS 탭바가 화면 위에 떠 있어 마지막 내용이 가리지 않게 그만큼 띄운다
          contentContainerStyle={[styles.body, { paddingBottom: 32 + tabBarSpace }]}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.greeting}>{staffName ? `${staffName} 선생님` : ' '}</Text>
          {dutyNames ? <Text style={styles.duties}>{dutyNames}</Text> : null}
          <Text style={styles.title} accessibilityRole="header">
            오늘 마음에 걸린 학생이 있나요?
          </Text>

          <CrisisContactCard />
          <PushOffCard />
          <InboxCard />
          <MeetingAlertsCard />
          <MeetingCard />
          {__DEV__ && <TestNotificationRow />}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${FIND_TITLE}. ${FIND_DESC}`}
            onPress={() => router.push('/find')}
            style={({ pressed }) => [styles.faceCard, pressed && styles.faceCardPressed]}
          >
            <View style={styles.faceIcon}>
              <FaceFindIcon color={colors.primary} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.faceTitle}>{FIND_TITLE}</Text>
              <Text style={styles.faceDesc}>{FIND_DESC}</Text>
            </View>
          </Pressable>

          <View style={styles.search}>
            <SearchIcon />
            <TextInput
              style={styles.searchInput}
              placeholder="이름 또는 학번으로 찾기"
              placeholderTextColor={colors.ink4}
              accessibilityLabel="이름 또는 학번으로 찾기"
              returnKeyType="search"
              onSubmitEditing={(e) => {
                const q = e.nativeEvent.text.trim();
                if (q) router.push({ pathname: '/find/search', params: { q } });
              }}
            />
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="위기 신호 바로 알리기. 자해, 학대 등"
            // 학생을 고르면 관찰 기록을 거치지 않고 바로 위기 신호 알리기로 간다
            onPress={() => openRecord({ purpose: 'crisis' })}
            style={({ pressed }) => [styles.crisis, pressed && styles.crisisPressed]}
          >
            <AlertIcon />
            <Text style={styles.crisisLabel}>위기 신호 바로 알리기</Text>
            <Text style={styles.crisisHint}>자해·학대 등</Text>
          </Pressable>

          {myClasses.length > 0 && (
            <Section title={isApiConfigured ? '내 반' : '내 수업 반'}>
              <View style={styles.chips}>
                {myClasses.map((c) => (
                  <Pressable
                    key={c}
                    accessibilityRole="button"
                    onPress={() => openRecord({ classroom: c })}
                    style={({ pressed }) => [styles.chip, pressed && styles.chipPressed]}
                  >
                    <Text style={styles.chipLabel}>{c}</Text>
                  </Pressable>
                ))}
              </View>
            </Section>
          )}

          {recent.length > 0 && (
            <Section title="최근 기록한 학생">
              <View style={styles.students}>
                {recent.map((s) => (
                  <Pressable
                    key={s.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${s.name} 기록하기`}
                    onPress={() =>
                      router.push({
                        pathname: '/observation/[studentId]',
                        params: toStudentParams(s),
                      })
                    }
                    style={({ pressed }) => [styles.student, pressed && styles.pressedFade]}
                  >
                    <View style={styles.avatar}>
                      <UserIcon color={colors.blue} />
                    </View>
                    <Text style={styles.studentName}>{s.name}</Text>
                  </Pressable>
                ))}
              </View>
            </Section>
          )}

        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

/**
 * 받은 위기 알림 바로가기. 수신 직무가 아니라 받은 알림이 없으면 보이지 않는다.
 * 홈에 돌아올 때마다 새로 불러온다.
 */
function InboxCard() {
  // 목록은 카드 표시 여부, 개수는 불러온 페이지가 아니라 서버 전체 미확인 수로 정한다
  const inbox = useAsync(
    'crisis-inbox:home',
    async () => {
      const [page, pending] = await Promise.all([fetchReceivedAlerts(), fetchUnreadCount()]);
      return { hasAny: page.alerts.length > 0 || pending > 0, pending };
    },
    () => '',
  );
  const { reload } = inbox;
  useReloadOnNotification('crisis_alert', reload);
  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      reload();
    }, [reload]),
  );

  if (inbox.state !== 'ready' || !inbox.data.hasAny) return null;
  const { pending } = inbox.data;
  const label = pending > 0 ? `확인하지 않은 위기 알림 ${pending}건` : '받은 위기 알림';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => router.push('/crisis/inbox')}
      style={({ pressed }) => [styles.inbox, pending > 0 && styles.inboxPending, pressed && styles.pressedFade]}
    >
      <View style={[styles.inboxIcon, pending > 0 && styles.inboxIconPending]}>
        <BellIcon size={18} color={pending > 0 ? '#fff' : colors.ink2} />
      </View>
      <Text style={[styles.inboxLabel, pending > 0 && styles.inboxLabelPending]}>{label}</Text>
      <ChevronRightIcon color={pending > 0 ? colors.crisis : colors.ink2} />
    </Pressable>
  );
}

/** 다가오는 회의 소집 바로가기. 참석할 회의가 없으면 보이지 않는다. */
function MeetingCard() {
  const list = useAsync('meeting-convocations:home', () => fetchMyConvocations(), () => '');
  const { reload } = list;
  useReloadOnNotification('meeting_convocation', reload);
  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      reload();
    }, [reload]),
  );

  if (list.state !== 'ready') return null;
  const upcoming = list.data.convocations
    .filter((c) => isUpcoming(c))
    .sort((a, b) => Date.parse(a.scheduled_at) - Date.parse(b.scheduled_at));
  if (upcoming.length === 0) return null;
  const label = `다가오는 회의 ${upcoming.length}건`;
  const next = meetingTime(upcoming[0].scheduled_at);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}. 다음 회의 ${next}`}
      onPress={() => router.push('/meeting')}
      style={({ pressed }) => [styles.inbox, styles.meeting, pressed && styles.pressedFade]}
    >
      <View style={[styles.inboxIcon, styles.meetingIcon]}>
        <ClockIcon size={18} color={colors.primary} />
      </View>
      <View style={styles.flex}>
        <Text style={[styles.inboxLabel, styles.meetingLabel]}>{label}</Text>
        <Text style={styles.meetingNext}>다음 회의 {next}</Text>
      </View>
      <ChevronRightIcon color={colors.primary} />
    </Pressable>
  );
}

/** 확인하지 않은 회의 알림(소집, 변경, 취소, 소집 검토). 없으면 보이지 않는다 */
function MeetingAlertsCard() {
  const unread = useAsync('meeting-unread:home', () => fetchMeetingUnreadCount(), () => '');
  const { reload } = unread;
  useReloadOnNotification('meeting_convocation', reload);
  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      reload();
    }, [reload]),
  );

  if (unread.state !== 'ready') return null;
  const { notices, reviews } = unread.data;
  if (notices + reviews === 0) return null;
  const label = `확인하지 않은 회의 알림 ${notices + reviews}건`;
  const sub = reviews > 0 ? `회의 소집 검토 ${reviews}건 포함` : '회의 일정 안내를 확인해 주세요';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}. ${sub}`}
      onPress={() => router.push('/meeting/notifications')}
      style={({ pressed }) => [styles.inbox, styles.meetingAlert, pressed && styles.pressedFade]}
    >
      <View style={[styles.inboxIcon, styles.meetingAlertIcon]}>
        <BellIcon size={18} color="#fff" />
      </View>
      <View style={styles.flex}>
        <Text style={[styles.inboxLabel, styles.meetingAlertLabel]}>{label}</Text>
        <Text style={styles.meetingAlertSub}>{sub}</Text>
      </View>
      <ChevronRightIcon color={colors.blue} />
    </Pressable>
  );
}

/**
 * 위기 알림 연락처를 아직 등록하지 않은 담당자에게 홈 맨 위에서 먼저 등록을 안내한다.
 * 직무는 관리자가 계정을 발급할 때 정한다. 위기 알림 직무(학교의 위기 알림 대상 설정 기준)가 없는 계정은
 * 서버가 조회를 FORBIDDEN 으로 막으므로, 오류가 나면 카드를 숨긴다. 등록하고 돌아오면 다시 확인해 사라진다.
 * 등록은 선택이라 "나중에"로 닫을 수 있다. 닫으면 앱을 다시 켤 때까지 보이지 않는다.
 */
let contactCardDismissed = false;

function CrisisContactCard() {
  const [dismissed, setDismissed] = useState(contactCardDismissed);
  const contact = useAsync('crisis-contact:home', fetchCrisisContact, () => '');
  const { reload } = contact;
  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      reload();
    }, [reload]),
  );

  if (dismissed || contact.state !== 'ready' || contact.data.registered) return null;
  const dismiss = () => {
    contactCardDismissed = true;
    setDismissed(true);
  };
  return (
    <View style={[styles.inbox, styles.contact]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="위기 알림 연락처 등록하기. 선택 사항이에요. 알림을 10분 안에 확인하지 못하면 문자로 알려드려요"
        onPress={() => router.push('/account/crisis-contact')}
        style={({ pressed }) => [styles.contactMain, pressed && styles.pressedFade]}
      >
        <View style={[styles.inboxIcon, styles.contactIcon]}>
          <PhoneIcon size={18} color="#fff" />
        </View>
        <View style={styles.flex}>
          <Text style={[styles.inboxLabel, styles.contactLabel]}>위기 알림 연락처 등록 (선택)</Text>
          <Text style={styles.contactDesc}>알림을 10분 안에 확인하지 못하면 문자로 알려드려요</Text>
        </View>
        <Text style={styles.contactAction}>등록</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="연락처 등록 나중에 하기"
        hitSlop={8}
        onPress={dismiss}
        style={({ pressed }) => pressed && styles.pressedFade}
      >
        <Text style={styles.contactLater}>나중에</Text>
      </Pressable>
    </View>
  );
}

/**
 * 알림 권한이 꺼져 있으면 위기 알림을 놓칠 수 있어 설정으로 안내한다.
 * 한 번도 묻지 않은 상태(undetermined)는 탭 레이아웃의 등록 과정이 직접 묻는다.
 */
function PushOffCard() {
  const permission = usePushPermission();
  if (permission !== 'denied') return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="알림이 꺼져 있어요. 위기 알림과 회의 소집을 받으려면 설정에서 켜 주세요. 설정 열기"
      onPress={() => Linking.openSettings()}
      style={({ pressed }) => [styles.inbox, styles.inboxPending, pressed && styles.pressedFade]}
    >
      <View style={[styles.inboxIcon, styles.inboxIconPending]}>
        <BellIcon size={18} color="#fff" />
      </View>
      <View style={styles.flex}>
        <Text style={[styles.inboxLabel, styles.inboxLabelPending, styles.pushOffLabel]}>알림이 꺼져 있어요</Text>
        <Text style={styles.pushOffDesc}>위기 알림과 회의 소집을 받으려면 켜 주세요</Text>
      </View>
      <Text style={styles.pushOffAction}>설정 열기</Text>
    </Pressable>
  );
}

/** 개발 빌드에서만 보임: 서버 없이 알림 표시와 탭 이동을 확인한다 */
function TestNotificationRow() {
  const send = (kind: NotificationKind) => {
    sendTestNotification(kind).catch((e) => console.warn('[push] 테스트 알림 실패', e));
  };
  return (
    <View style={styles.devRow}>
      <Text style={styles.devLabel}>개발용 · 3초 뒤 알림</Text>
      <LinkButton label="위기" onPress={() => send('crisis_alert')} />
      <LinkButton label="회의" onPress={() => send('meeting_convocation')} />
    </View>
  );
}

const SAVED_NOTICE_MS = 5000;
const SAVED_NOTICE_ANIM_MS = 220;

/**
 * 관찰 기록을 새로 저장하고 홈으로 돌아오면(saved 파라미터) 잠깐 "저장했어요"를 보여준다.
 * 한 번 보여준 기록 id 는 기억해 두어, 다른 탭에 다녀와도 다시 뜨지 않는다. 새로 저장하면 id 가 바뀌어 또 뜬다.
 * (setParams 로 지우면 그사이 다른 화면으로 옮겨 갔을 때 그 화면의 파라미터를 건드릴 수 있어 쓰지 않는다)
 * 눈에 잘 띄도록 진한 초록 배경으로 위에서 내려오고, 사라질 때도 부드럽게 올라간다.
 */
function SavedNotice() {
  const { saved } = useLocalSearchParams<{ saved?: string }>();
  const [hidden, setHidden] = useState<string | null>(null);
  const visible = !!saved && saved !== hidden;
  const [anim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!visible) return;
    // Android 는 accessibilityLiveRegion 으로 읽어 주고, iOS 는 직접 알린다
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility('기록을 저장했어요');
    anim.setValue(0);
    Animated.timing(anim, {
      toValue: 1,
      duration: SAVED_NOTICE_ANIM_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    }).start();
    const t = setTimeout(() => {
      Animated.timing(anim, {
        toValue: 0,
        duration: SAVED_NOTICE_ANIM_MS,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: Platform.OS !== 'web',
      }).start(() => setHidden(saved));
    }, SAVED_NOTICE_MS);
    return () => clearTimeout(t);
  }, [visible, saved, anim]);

  if (!visible) return null;
  return (
    <Animated.View
      style={[
        styles.saved,
        {
          opacity: anim,
          transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [-16, 0] }) }],
        },
      ]}
      accessibilityLiveRegion="polite"
    >
      <View style={styles.savedCheck}>
        <CheckIcon size={16} color={colors.primary} />
      </View>
      <View style={styles.flex}>
        <Text style={styles.savedText}>기록을 저장했어요</Text>
        <Text style={styles.savedSub}>내 기록에서 다시 볼 수 있어요</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="저장한 기록 보기"
        hitSlop={8}
        onPress={() => {
          setHidden(saved);
          router.push({ pathname: '/my-records', params: { saved } });
        }}
        style={({ pressed }) => [styles.savedLinkBox, pressed && styles.pressedFade]}
      >
        <Text style={styles.savedLink}>보기</Text>
      </Pressable>
    </Animated.View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

const AVATAR = 56;

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface, alignItems: 'center' },
  frame: { flex: 1, width: '100%', maxWidth: MAX_APP_WIDTH, backgroundColor: colors.bg },
  flex: { flex: 1 },
  body: { paddingHorizontal: GUTTER, paddingTop: 18, paddingBottom: 32 },

  greeting: { fontSize: 14, color: colors.ink2 },
  duties: { fontSize: 12.5, color: colors.ink3, marginTop: 2 },
  title: { fontSize: 21, lineHeight: 30, fontWeight: '700', letterSpacing: -0.6, marginTop: 4 },

  inbox: {
    marginTop: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
  },
  inboxPending: { backgroundColor: colors.crisisSoft, borderColor: colors.crisisBorder },
  inboxIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inboxIconPending: { backgroundColor: colors.crisis },
  inboxLabel: { flex: 1, fontSize: 14.5, fontWeight: '600', color: colors.ink2 },
  inboxLabelPending: { fontWeight: '700', color: colors.crisis },
  meeting: { marginTop: 10, backgroundColor: colors.primarySoft, borderColor: colors.primarySoft },
  meetingIcon: { backgroundColor: colors.surface },
  meetingLabel: { flex: 0, fontWeight: '700', color: colors.primaryInk },
  meetingNext: { fontSize: 12.5, color: colors.primaryInk, marginTop: 2 },
  meetingAlert: { marginTop: 10, backgroundColor: colors.blueSoft, borderColor: colors.blueSoft },
  meetingAlertIcon: { backgroundColor: colors.blue },
  meetingAlertLabel: { flex: 0, fontWeight: '700', color: colors.blueInk },
  meetingAlertSub: { fontSize: 12.5, color: colors.blueInk, marginTop: 2 },
  contact: { backgroundColor: colors.orangeSoft, borderColor: colors.orangeSoft },
  contactIcon: { backgroundColor: colors.orangeInk },
  contactLabel: { flex: 0, fontWeight: '700', color: colors.orangeInk },
  contactDesc: { fontSize: 12.5, color: colors.orangeInk, marginTop: 2 },
  contactMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  contactAction: { fontSize: 13, fontWeight: '700', color: colors.orangeInk },
  contactLater: { fontSize: 12.5, color: colors.ink3 },
  pushOffLabel: { flex: 0 },
  pushOffDesc: { fontSize: 12.5, color: colors.crisis, marginTop: 2 },
  pushOffAction: { fontSize: 13, fontWeight: '700', color: colors.crisis },
  devRow: { marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 12 },
  devLabel: { fontSize: 12, color: colors.ink3 },

  faceCard: {
    marginTop: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: colors.primary,
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 20,
  },
  faceCardPressed: { backgroundColor: colors.primaryPressed, transform: [{ scale: 0.99 }] },
  faceIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.lg,
    backgroundColor: colors.scannerAccent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  faceTitle: { fontSize: 17, fontWeight: '700', color: '#fff', letterSpacing: -0.4 },
  faceDesc: { fontSize: 13, color: 'rgba(255,255,255,0.85)', marginTop: 3 },

  search: {
    marginTop: 18,
    height: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    borderRadius: radius.lg,
  },
  searchInput: { flex: 1, height: '100%', fontSize: 15, color: colors.ink },

  crisis: {
    marginTop: 18,
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.crisisLine,
    borderRadius: radius.lg,
  },
  crisisPressed: { backgroundColor: '#FBEDEB' },
  crisisLabel: { flex: 1, fontSize: 15, fontWeight: '700', color: colors.crisis },
  crisisHint: { fontSize: 12, color: colors.crisis },

  saved: {
    marginHorizontal: GUTTER,
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: radius.lg,
    backgroundColor: colors.primary,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  savedCheck: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  savedText: { fontSize: 15, fontWeight: '700', color: '#fff', letterSpacing: -0.3 },
  savedSub: { fontSize: 12.5, color: 'rgba(255,255,255,0.85)', marginTop: 2 },
  savedLinkBox: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  savedLink: { fontSize: 13, fontWeight: '700', color: '#fff' },

  section: { marginTop: 22 },
  sectionTitle: { fontSize: 15, fontWeight: '700', marginBottom: 12 },

  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 16,
    height: 44,
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    borderRadius: radius.pill,
  },
  chipPressed: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  chipLabel: { fontSize: 14 },

  students: { flexDirection: 'row', gap: 22, paddingHorizontal: 4 },
  student: { alignItems: 'center', gap: 8 },
  avatar: {
    width: AVATAR,
    height: AVATAR,
    borderRadius: AVATAR / 2,
    backgroundColor: colors.blueSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  studentName: { fontSize: 12.5, color: colors.ink2 },

  pressedFade: { opacity: 0.6 },
});
