import { useRef, useEffect, memo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Animated, Easing } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../constants/theme';

// Product-grade segmented control. Animated thumb slides to the selected
// segment. Options: { key, label, icon? }. Fully controlled.
function SegmentedControl({ options, value, onChange, accent = theme.colors.accent, compact = false }) {
  const count = options.length;
  const thumb = useRef(new Animated.Value(0)).current;
  const idx = Math.max(0, options.findIndex(o => o.key === value));

  useEffect(() => {
    Animated.timing(thumb, {
      toValue: idx,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [idx]);

  const padH = compact ? 10 : 14;
  const padV = compact ? 7 : 9;
  const height = compact ? 30 : 36;

  const thumbLeft = thumb.interpolate({
    inputRange: options.map((_, i) => i),
    outputRange: options.map((_, i) => `${(i / count) * 100}%`),
  });

  return (
    <View style={[styles.track, { height: height + 8 }]}>
      <Animated.View
        style={[
          styles.thumb,
          {
            left: thumbLeft,
            width: `${100 / count}%`,
            height,
            backgroundColor: accent + '22',
            borderColor: accent + '55',
          },
        ]}
      />
      {options.map((opt, i) => {
        const selected = i === idx;
        return (
          <TouchableOpacity
            key={opt.key}
            onPress={() => onChange(opt.key)}
            activeOpacity={0.7}
            style={[styles.seg, { paddingHorizontal: padH, paddingVertical: padV }]}
          >
            {opt.icon && (
              <Ionicons
                name={opt.icon}
                size={compact ? 13 : 14}
                color={selected ? accent : theme.colors.textMuted}
                style={{ marginRight: opt.label ? 5 : 0 }}
              />
            )}
            {opt.label && (
              <Text
                numberOfLines={1}
                style={[
                  styles.segText,
                  { fontSize: compact ? 11 : 12 },
                  { color: selected ? accent : theme.colors.textSecond },
                  selected && { fontWeight: '800' },
                ]}
              >
                {opt.label}
              </Text>
            )}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    alignItems: 'stretch',
    backgroundColor: theme.colors.cardAlt,
    borderRadius: 12,
    padding: 4,
    position: 'relative',
    overflow: 'hidden',
  },
  thumb: {
    position: 'absolute',
    top: 4,
    borderRadius: 9,
    borderWidth: 1,
  },
  seg: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  segText: { fontWeight: '700', letterSpacing: 0.2 },
});

export default memo(SegmentedControl);
