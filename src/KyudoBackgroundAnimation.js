/**
 * ログイン画面の後ろで動く飾り（矢が 2 本と的の輪、金の星屑）の端末用（iOS・Android）。
 * SVG を Reanimated で回す。
 *
 * ブラウザ用（three.js）は KyudoBackgroundAnimation.web.js。分けてあるのは、ブラウザの束に
 * 使わない react-native-reanimated（約 680KB）を入れないため（2026-12-04 本人 ⑧）
 */
import iroの組 from './iro.js';
const { 色 } = iroの組;
import { useEffect } from 'react';
import { StyleSheet, View, Dimensions } from './rn';

const Svg = require('react-native-svg').default;
const { Circle, G, Path, Line } = require('react-native-svg');
const Animated = require('react-native-reanimated').default;
const {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  withSequence,
  Easing,
} = require('react-native-reanimated');

const KyudoBackgroundAnimation = () => {
  const rotation = useSharedValue(0);
  const translateY = useSharedValue(0);

  useEffect(() => {
    // 的と全体のゆっくりとした回転
    rotation.value = withRepeat(withTiming(360, { duration: 35000, easing: Easing.linear }), -1, false);

    // 上下の緩やかな浮遊モーション
    translateY.value = withRepeat(
      withSequence(
        withTiming(15, { duration: 6000, easing: Easing.inOut(Easing.ease) }),
        withTiming(-15, { duration: 6000, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      true
    );
  }, []);

  const animatedStyle = useAnimatedStyle(() => {
    return { transform: [{ rotate: `${rotation.value}deg` }, { translateY: translateY.value }] };
  });

  const screenWidth = Dimensions.get('window').width;
  const scale = screenWidth > 500 ? 1.0 : 0.85;

  return (
    <View style={styles.nativeContainer}>
      <Animated.View style={[styles.animationWrapper, animatedStyle, { transform: [{ scale }] }]}>
        <Svg width="480" height="480" viewBox="0 0 480 480">
          {/* 的の輪 */}
          <Circle cx="240" cy="240" r="239" stroke={色.金} strokeWidth="1" strokeOpacity="0.25" />
          <Circle cx="240" cy="240" r="186" stroke={色.紫_明るい} strokeWidth="1" strokeOpacity="0.3" />
          <Circle cx="240" cy="240" r="133" stroke={色.金} strokeWidth="1" strokeOpacity="0.4" />
          <Circle cx="240" cy="240" r="84" stroke={色.紫_明るい} strokeWidth="1" strokeOpacity="0.5" />
          <Circle cx="240" cy="240" r="42" stroke={色.金_明るい} strokeWidth="1.5" strokeOpacity="0.75" />
          <Circle cx="240" cy="240" r="10" fill={色.金_明るい} fillOpacity="0.8" />

          {/* 縦横の線 */}
          <Line
            x1="240"
            y1="0"
            x2="240"
            y2="480"
            stroke={色.紫_明るい}
            strokeWidth="0.5"
            strokeOpacity="0.15"
          />
          <Line
            x1="0"
            y1="240"
            x2="480"
            y2="240"
            stroke={色.紫_明るい}
            strokeWidth="0.5"
            strokeOpacity="0.15"
          />

          {/* 手前の矢 */}
          <G transform="translate(225, 240) rotate(-35)">
            {/* シャフト */}
            <Line
              x1="0"
              y1="-120"
              x2="0"
              y2="120"
              stroke={色.金_明るい}
              strokeWidth="1.8"
              strokeOpacity="0.9"
            />
            {/* 筈 */}
            <Path
              d="M-2.5,-120 L-2.5,-126 L0,-123 L2.5,-126 L2.5,-120"
              stroke={色.金_明るい}
              strokeWidth="1.5"
              fill="none"
            />
            {/* 矢尻 */}
            <Path d="M0,120 L-4,112 L4,112 Z" fill={色.金_明るい} />
            {/* 矧糸 */}
            <Line x1="-3" y1="-110" x2="3" y2="-110" stroke={色.金_明るい} strokeWidth="2" />
            <Line x1="-3" y1="-60" x2="3" y2="-60" stroke={色.金_明るい} strokeWidth="2" />
            {/* 矢羽根 (左・右のフラット表現) */}
            <Path d="M0,-100 L12,-115 L8,-117 L0,-120" fill={色.金_明るい} fillOpacity="0.85" />
            <Path d="M0,-100 L-12,-115 L-8,-117 L0,-120" fill={色.金_明るい} fillOpacity="0.85" />
            {/* 羽軸 */}
            <Line x1="1" y1="-100" x2="1" y2="-119" stroke={色.金} strokeWidth="1" strokeOpacity="0.5" />
            <Line x1="-1" y1="-100" x2="-1" y2="-119" stroke={色.金} strokeWidth="1" strokeOpacity="0.5" />
          </G>

          {/* 奥の矢 */}
          <G transform="translate(255, 220) rotate(-35)" opacity="0.6">
            {/* シャフト */}
            <Line x1="0" y1="-120" x2="0" y2="120" stroke={色.金} strokeWidth="1.5" strokeOpacity="0.75" />
            {/* 筈 */}
            <Path
              d="M-2,-120 L-2,-126 L0,-123 L2,-126 L2,-120"
              stroke={色.金}
              strokeWidth="1.2"
              fill="none"
            />
            {/* 矢尻 */}
            <Path d="M0,120 L-3,112 L3,112 Z" fill={色.金} />
            {/* 矢羽根 */}
            <Path d="M0,-100 L10,-115 L7,-117 L0,-120" fill={色.金} fillOpacity="0.7" />
            <Path d="M0,-100 L-10,-115 L-7,-117 L0,-120" fill={色.金} fillOpacity="0.7" />
          </G>
        </Svg>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  nativeContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: -1,
    backgroundColor: 色.夜,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  animationWrapper: { width: 480, height: 480, justifyContent: 'center', alignItems: 'center' },
});

export default KyudoBackgroundAnimation;
