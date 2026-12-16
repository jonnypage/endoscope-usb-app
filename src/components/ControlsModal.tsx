import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { CameraControl } from '../../modules/uvc-camera/src';
import { ControlSlider } from './ControlSlider';

interface ControlsModalProps {
  visible: boolean;
  controls: CameraControl[];
  autoFocusSupported: boolean;
  autoFocusEnabled: boolean;
  onSetControl: (key: string, value: number) => void;
  onSetAutoFocus: (enabled: boolean) => void;
  onReset: () => void;
  onClose: () => void;
}

export function ControlsModal({
  visible,
  controls,
  autoFocusSupported,
  autoFocusEnabled,
  onSetControl,
  onSetAutoFocus,
  onReset,
  onClose,
}: ControlsModalProps) {
  const [draftValues, setDraftValues] = useState<Record<string, number>>({});

  const supportedControls = controls.filter((c) => c.supported);

  const handleReset = () => {
    setDraftValues({});
    onReset();
  };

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
              <Ionicons name="options-outline" size={20} color="#38BDF8" />
              <Text style={styles.title}>UVC Camera Controls</Text>
            </View>
            <View style={styles.headerActions}>
              {supportedControls.length > 0 && (
                <Pressable onPress={handleReset} style={styles.resetBtn}>
                  <Text style={styles.resetText}>Reset</Text>
                </Pressable>
              )}
              <Pressable onPress={onClose} hitSlop={10}>
                <Ionicons name="close" size={24} color="#94A3B8" />
              </Pressable>
            </View>
          </View>

          <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>
            {autoFocusSupported && (
              <View style={styles.switchRow}>
                <View>
                  <Text style={styles.switchTitle}>Auto Focus</Text>
                  <Text style={styles.switchSubtitle}>
                    Disable to adjust focus manually
                  </Text>
                </View>
                <Switch
                  value={autoFocusEnabled}
                  onValueChange={onSetAutoFocus}
                  trackColor={{ false: '#334155', true: '#0284C7' }}
                  thumbColor={autoFocusEnabled ? '#38BDF8' : '#94A3B8'}
                />
              </View>
            )}

            {supportedControls.length === 0 ? (
              <View style={styles.emptyBox}>
                <Ionicons name="information-circle-outline" size={28} color="#64748B" />
                <Text style={styles.emptyTitle}>No UVC Image Controls Exposed</Text>
                <Text style={styles.emptySubtitle}>
                  This camera does not report software UVC adjustments. Use the physical
                  dial on the endoscope cable to control tip LED brightness.
                </Text>
              </View>
            ) : (
              supportedControls.map((ctrl) => (
                <ControlSlider
                  key={ctrl.key}
                  label={ctrl.label}
                  value={draftValues[ctrl.key] ?? ctrl.value}
                  onChange={(val) => {
                    setDraftValues((prev) => ({ ...prev, [ctrl.key]: val }));
                  }}
                  onComplete={(val) => {
                    setDraftValues((prev) => {
                      const next = { ...prev };
                      delete next[ctrl.key];
                      return next;
                    });
                    onSetControl(ctrl.key, val);
                  }}
                />
              ))
            )}

            <View style={styles.tipBox}>
              <Ionicons name="bulb-outline" size={16} color="#FBBF24" />
              <Text style={styles.tipText}>
                Tip: Most USB endoscopes control the tip LED ring with a physical wheel
                on the USB cable rather than over software UVC commands.
              </Text>
            </View>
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
    maxHeight: '72%',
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
    marginBottom: 16,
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
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  resetBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#1E293B',
  },
  resetText: {
    color: '#38BDF8',
    fontSize: 13,
    fontWeight: '600',
  },
  scroll: {
    flexGrow: 0,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 14,
    backgroundColor: '#1E293B',
    borderRadius: 12,
    marginBottom: 16,
  },
  switchTitle: {
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '600',
  },
  switchSubtitle: {
    color: '#94A3B8',
    fontSize: 12,
    marginTop: 2,
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 24,
    paddingHorizontal: 16,
    backgroundColor: '#1E293B',
    borderRadius: 14,
    gap: 8,
    marginBottom: 16,
  },
  emptyTitle: {
    color: '#E2E8F0',
    fontSize: 15,
    fontWeight: '600',
  },
  emptySubtitle: {
    color: '#94A3B8',
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  tipBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: 'rgba(251, 191, 36, 0.08)',
    borderRadius: 10,
    padding: 12,
    marginTop: 4,
    marginBottom: 8,
  },
  tipText: {
    flex: 1,
    color: '#CBD5E1',
    fontSize: 12,
    lineHeight: 17,
  },
});
