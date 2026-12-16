import React, { useState } from 'react';
import {
  GestureResponderEvent,
  LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

interface ControlSliderProps {
  label: string;
  value: number;
  min?: number;
  max?: number;
  onChange: (nextValue: number) => void;
  onComplete?: (finalValue: number) => void;
}

export function ControlSlider({
  label,
  value,
  min = 0,
  max = 100,
  onChange,
  onComplete,
}: ControlSliderProps) {
  const [trackWidth, setTrackWidth] = useState(1);

  const clamped = Math.max(min, Math.min(max, value));
  const ratio = max > min ? (clamped - min) / (max - min) : 0;

  const valueFromEvent = (evt: GestureResponderEvent): number => {
    const x = Math.max(0, Math.min(trackWidth, evt.nativeEvent.locationX));
    const nextRatio = trackWidth > 0 ? x / trackWidth : 0;
    return Math.round(min + nextRatio * (max - min));
  };

  const handleLayout = (event: LayoutChangeEvent) => {
    const w = Math.max(1, event.nativeEvent.layout.width);
    setTrackWidth(w);
  };

  const stepBy = (delta: number) => {
    const nextVal = Math.max(min, Math.min(max, clamped + delta));
    onChange(nextVal);
    onComplete?.(nextVal);
  };

  const thumbLeft = Math.max(0, Math.min(trackWidth - 20, ratio * (trackWidth - 20)));

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.valueText}>{clamped}%</Text>
      </View>

      <View style={styles.controlsRow}>
        <Pressable
          style={({ pressed }) => [styles.stepBtn, pressed && styles.stepBtnPressed]}
          onPress={() => stepBy(-5)}
          hitSlop={8}
        >
          <Text style={styles.stepBtnText}>-</Text>
        </Pressable>

        <View
          style={styles.trackTouchArea}
          pointerEvents="box-only"
          onLayout={handleLayout}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderGrant={(evt) => onChange(valueFromEvent(evt))}
          onResponderMove={(evt) => onChange(valueFromEvent(evt))}
          onResponderRelease={(evt) => {
            const finalVal = valueFromEvent(evt);
            onChange(finalVal);
            onComplete?.(finalVal);
          }}
        >
          <View style={styles.trackBackground}>
            <View style={[styles.trackFill, { width: `${ratio * 100}%` }]} />
          </View>
          <View style={[styles.thumb, { left: thumbLeft }]} />
        </View>

        <Pressable
          style={({ pressed }) => [styles.stepBtn, pressed && styles.stepBtnPressed]}
          onPress={() => stepBy(5)}
          hitSlop={8}
        >
          <Text style={styles.stepBtnText}>+</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: 16,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  label: {
    color: '#E2E8F0',
    fontSize: 14,
    fontWeight: '600',
  },
  valueText: {
    color: '#38BDF8',
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  stepBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#334155',
  },
  stepBtnPressed: {
    backgroundColor: '#334155',
  },
  stepBtnText: {
    color: '#F8FAFC',
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 18,
  },
  trackTouchArea: {
    flex: 1,
    height: 32,
    justifyContent: 'center',
  },
  trackBackground: {
    height: 6,
    borderRadius: 3,
    backgroundColor: '#1E293B',
    overflow: 'hidden',
  },
  trackFill: {
    height: '100%',
    backgroundColor: '#38BDF8',
  },
  thumb: {
    position: 'absolute',
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 2,
    borderColor: '#38BDF8',
    elevation: 3,
  },
});
