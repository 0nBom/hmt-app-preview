import { Tabs } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { DocumentIcon, PlusIcon, TabHomeIcon } from '@/components/Icons';
import { colors, MAX_APP_WIDTH } from '@/constants/theme';

/**
 * 웹 미리보기용 하단 탭바.
 * 넓은 화면에서도 폰 폭(MAX_APP_WIDTH)으로 가운데 고정하고,
 * 앱처럼 아이콘 아래 라벨이 오도록 강제한다.
 * 탭바 양옆(폰 폭 바깥) 여백은 화면 바깥 배경과 같은 흰색으로 맞춘다.
 */
export default function TabsLayout() {
  return (
    <View style={styles.root}>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.ink3,
          tabBarLabelPosition: 'below-icon',
          tabBarLabelStyle: styles.label,
          tabBarItemStyle: styles.item,
          tabBarStyle: styles.bar,
          sceneStyle: { backgroundColor: colors.bg },
        }}
      >
        <Tabs.Screen
          name="home"
          options={{ title: '홈', tabBarIcon: ({ color }) => <TabHomeIcon color={color} /> }}
        />
        <Tabs.Screen
          name="record"
          options={{ title: '기록', tabBarIcon: ({ color }) => <PlusIcon color={color} /> }}
        />
        <Tabs.Screen
          name="my-records"
          options={{ title: '내 기록', tabBarIcon: ({ color }) => <DocumentIcon color={color} /> }}
        />
      </Tabs>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  bar: {
    width: '100%',
    maxWidth: MAX_APP_WIDTH,
    alignSelf: 'center',
    height: 64,
    paddingTop: 2,
    paddingBottom: 0,
    backgroundColor: colors.surface,
    borderTopColor: colors.line,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  item: { paddingVertical: 0 },
  label: { fontSize: 11, lineHeight: 14, fontWeight: '600' },
});
