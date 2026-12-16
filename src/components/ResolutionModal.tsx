import React from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { ResolutionOption } from '../../modules/uvc-camera/src';

interface ResolutionModalProps {
  visible: boolean;
  resolutions: ResolutionOption[];
  currentWidth: number;
  currentHeight: number;
  currentFormat: number;
  isRecording: boolean;
  onSelect: (option: ResolutionOption) => void;
  onClose: () => void;
}

export function ResolutionModal({
  visible,
  resolutions,
  currentWidth,
  currentHeight,
  currentFormat,
  isRecording,
  onSelect,
  onClose,
}: ResolutionModalProps) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.handle} />

          <View style={styles.header}>
            <View style={styles.titleRow}>
              <Ionicons name="resize-outline" size={20} color="#38BDF8" />
              <Text style={styles.title}>Video Resolution</Text>
            </View>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={24} color="#94A3B8" />
            </Pressable>
          </View>

          {isRecording && (
            <View style={styles.warningBox}>
              <Ionicons name="alert-circle-outline" size={16} color="#F87171" />
              <Text style={styles.warningText}>
                Stop recording before switching resolution.
              </Text>
            </View>
          )}

          <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>
            {resolutions.length === 0 ? (
              <Text style={styles.emptyText}>
                Connect a USB camera to inspect its supported resolutions.
              </Text>
            ) : (
              resolutions.map((res) => {
                const isActive =
                  res.width === currentWidth &&
                  res.height === currentHeight &&
                  res.frameFormat === currentFormat;

                return (
                  <Pressable
                    key={`${res.width}x${res.height}-${res.frameFormat}`}
                    disabled={isRecording}
                    onPress={() => onSelect(res)}
                    style={({ pressed }) => [
                      styles.optionRow,
                      isActive && styles.optionRowActive,
                      pressed && !isRecording && styles.optionRowPressed,
                      isRecording && styles.optionRowDisabled,
                    ]}
                  >
                    <View style={styles.optionLeft}>
                      <Text style={styles.optionDim}>
                        {res.width} × {res.height}
                      </Text>
                      <View style={styles.badge}>
                        <Text style={styles.badgeText}>{res.formatLabel}</Text>
                      </View>
                      <Text style={styles.fpsText}>{res.fps} fps</Text>
                    </View>

                    {isActive && (
                      <Ionicons name="checkmark-circle" size={22} color="#38BDF8" />
                    )}
                  </Pressable>
                );
              })
            )}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.65)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#0F172A',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 28,
    maxHeight: '70%',
    borderTopWidth: 1,
    borderColor: '#1E293B',
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#334155',
    marginBottom: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    color: '#F8FAFC',
    fontSize: 17,
    fontWeight: '700',
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(248, 113, 113, 0.12)',
    padding: 10,
    borderRadius: 10,
    marginBottom: 12,
  },
  warningText: {
    color: '#FCA5A5',
    fontSize: 13,
  },
  scroll: {
    flexGrow: 0,
  },
  emptyText: {
    color: '#94A3B8',
    fontSize: 14,
    textAlign: 'center',
    paddingVertical: 24,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: '#1E293B',
    marginBottom: 8,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  optionRowActive: {
    borderColor: '#38BDF8',
    backgroundColor: 'rgba(56, 189, 248, 0.1)',
  },
  optionRowPressed: {
    backgroundColor: '#334155',
  },
  optionRowDisabled: {
    opacity: 0.5,
  },
  optionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  optionDim: {
    color: '#F8FAFC',
    fontSize: 15,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: '#0F172A',
  },
  badgeText: {
    color: '#38BDF8',
    fontSize: 11,
    fontWeight: '700',
  },
  fpsText: {
    color: '#94A3B8',
    fontSize: 13,
  },
});
