import React, { useState } from 'react';
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { UvcCamera, UvcCameraView } from './modules/uvc-camera/src';
import { CapturePreviewModal } from './src/components/CapturePreviewModal';
import { ControlsModal } from './src/components/ControlsModal';
import { ResolutionModal } from './src/components/ResolutionModal';
import { useUvcCamera } from './src/hooks/useUvcCamera';

function formatTimer(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function EndoscopeScreen() {
  const insets = useSafeAreaInsets();
  const {
    cameraState,
    devices,
    hasCameraPermission,
    usbHostSupported,
    recordingMs,
    rotation,
    mirrorHorizontal,
    mirrorVertical,
    resizeMode,
    lastCapture,
    isCapturingPhoto,
    bannerMessage,
    checkAndRequestCameraPermission,
    refreshAndConnect,
    disconnect,
    rotateNext,
    toggleMirrorHorizontal,
    toggleMirrorVertical,
    toggleResizeMode,
    selectResolution,
    updateControl,
    toggleAutoFocus,
    resetControls,
    takePhoto,
    toggleRecording,
  } = useUvcCamera();

  const [controlsOpen, setControlsOpen] = useState(false);
  const [resolutionOpen, setResolutionOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const isConnected = cameraState.isConnected;
  const formatLabel = cameraState.frameFormat === 1 ? 'MJPEG' : 'YUYV';

  const statusColor =
    cameraState.connectionState === 'connected'
      ? '#10B981'
      : cameraState.connectionState === 'connecting' ||
          cameraState.connectionState === 'requesting_permission'
        ? '#F59E0B'
        : cameraState.connectionState === 'error'
          ? '#EF4444'
          : '#64748B';

  return (
    <View style={styles.root}>
      <StatusBar style="light" />

      {/* Fullscreen Live Video Viewport */}
      <View style={styles.viewport}>
        <UvcCameraView
          style={styles.cameraView}
          autoConnect={hasCameraPermission}
          rotation={rotation}
          mirrorHorizontal={mirrorHorizontal}
          mirrorVertical={mirrorVertical}
          resizeMode={resizeMode}
        />

        {/* Empty / Diagnostic Overlay when camera stream is not active */}
        {!isConnected && (
          <View style={styles.emptyOverlay}>
            <View style={styles.emptyCard}>
              <View style={styles.iconCircle}>
                <Ionicons name="videocam-off-outline" size={34} color="#38BDF8" />
              </View>

              <Text style={styles.emptyTitle}>USB Endoscope Ready</Text>
              <Text style={styles.emptyBody}>
                {!UvcCamera.isAvailable()
                  ? 'Native UVC module requires an Android development build (Expo Go is not supported).'
                  : !usbHostSupported
                    ? 'This Android device does not advertise USB Host (OTG) support.'
                    : cameraState.statusMessage || 'Connect a USB UVC endoscope or webcam via USB-C / OTG.'}
              </Text>

              {!hasCameraPermission && (
                <Pressable
                  style={styles.primaryBtn}
                  onPress={async () => {
                    const ok = await checkAndRequestCameraPermission();
                    if (ok) refreshAndConnect(null);
                  }}
                >
                  <Ionicons name="shield-checkmark-outline" size={18} color="#0F172A" />
                  <Text style={styles.primaryBtnText}>Grant Camera Permission</Text>
                </Pressable>
              )}

              {hasCameraPermission && devices.length > 0 && (
                <View style={styles.deviceList}>
                  <Text style={styles.deviceListLabel}>Detected USB Cameras</Text>
                  {devices.map((dev) => (
                    <Pressable
                      key={dev.deviceId}
                      style={styles.deviceRow}
                      onPress={() => refreshAndConnect(dev.deviceId)}
                    >
                      <View>
                        <Text style={styles.deviceName}>{dev.productName}</Text>
                        <Text style={styles.deviceMeta}>
                          VID:{dev.vendorId.toString(16).padStart(4, '0')} PID:
                          {dev.productId.toString(16).padStart(4, '0')}
                        </Text>
                      </View>
                      <View style={styles.connectPill}>
                        <Text style={styles.connectPillText}>Connect</Text>
                      </View>
                    </Pressable>
                  ))}
                </View>
              )}

              {hasCameraPermission && devices.length === 0 && UvcCamera.isAvailable() && (
                <Pressable
                  style={styles.secondaryBtn}
                  onPress={() => refreshAndConnect(null)}
                >
                  <Ionicons name="refresh" size={17} color="#38BDF8" />
                  <Text style={styles.secondaryBtnText}>Scan USB Devices</Text>
                </Pressable>
              )}
            </View>
          </View>
        )}
      </View>

      {/* Top HUD */}
      <View style={[styles.topHud, { paddingTop: insets.top + 8 }]}>
        <View style={styles.statusPill}>
          <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
          <Text style={styles.statusText} numberOfLines={1}>
            {isConnected
              ? cameraState.productName || 'USB Camera'
              : cameraState.connectionState === 'requesting_permission'
                ? 'USB Permission...'
                : cameraState.connectionState === 'connecting'
                  ? 'Connecting...'
                  : 'Disconnected'}
          </Text>
        </View>

        <View style={styles.topRightGroup}>
          {cameraState.isRecording && (
            <View style={styles.recPill}>
              <View style={styles.recDot} />
              <Text style={styles.recText}>REC {formatTimer(recordingMs)}</Text>
            </View>
          )}

          {isConnected && (
            <Pressable
              style={styles.resPill}
              onPress={() => setResolutionOpen(true)}
            >
              <Text style={styles.resText}>
                {cameraState.width}×{cameraState.height} {formatLabel}
              </Text>
              <Ionicons name="chevron-down" size={14} color="#94A3B8" />
            </Pressable>
          )}

          <Pressable
            style={styles.iconPill}
            onPress={() => (isConnected ? disconnect() : refreshAndConnect(null))}
            hitSlop={8}
          >
            <Ionicons
              name={isConnected ? 'power-outline' : 'refresh-outline'}
              size={18}
              color={isConnected ? '#F87171' : '#38BDF8'}
            />
          </Pressable>
        </View>
      </View>

      {/* Transient Toast Banner */}
      {bannerMessage && (
        <View style={[styles.toastWrap, { top: insets.top + 60 }]}>
          <Text style={styles.toastText}>{bannerMessage}</Text>
        </View>
      )}

      {/* Bottom Camera Controls & Shutter Dock */}
      <View style={[styles.bottomDock, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        <View style={styles.quickStrip}>
          <QuickAction
            icon="refresh-outline"
            label={`${rotation}°`}
            active={rotation !== 0}
            onPress={rotateNext}
          />
          <QuickAction
            icon="swap-horizontal-outline"
            label="Flip H"
            active={mirrorHorizontal}
            onPress={toggleMirrorHorizontal}
          />
          <QuickAction
            icon="swap-vertical-outline"
            label="Flip V"
            active={mirrorVertical}
            onPress={toggleMirrorVertical}
          />
          <QuickAction
            icon={resizeMode === 'contain' ? 'scan-outline' : 'expand-outline'}
            label={resizeMode === 'contain' ? 'Fit' : 'Fill'}
            active={resizeMode === 'cover'}
            onPress={toggleResizeMode}
          />
          <QuickAction
            icon="options-outline"
            label="Controls"
            disabled={!isConnected}
            onPress={() => setControlsOpen(true)}
          />
        </View>

        <View style={styles.shutterRow}>
          {/* Last Capture Thumbnail */}
          <Pressable
            style={styles.thumbSlot}
            onPress={() => lastCapture && setPreviewOpen(true)}
            disabled={!lastCapture}
          >
            {lastCapture?.kind === 'photo' ? (
              <Image source={{ uri: lastCapture.uri }} style={styles.thumbImage} />
            ) : lastCapture?.kind === 'video' ? (
              <View style={styles.thumbVideo}>
                <Ionicons name="videocam" size={20} color="#38BDF8" />
              </View>
            ) : (
              <Ionicons name="images-outline" size={22} color="#475569" />
            )}
          </Pressable>

          {/* Center Photo & Video Buttons */}
          <View style={styles.captureButtons}>
            <Pressable
              style={({ pressed }) => [
                styles.photoButton,
                !isConnected && styles.disabledOpacity,
                pressed && isConnected && styles.buttonPressed,
              ]}
              disabled={!isConnected || isCapturingPhoto}
              onPress={takePhoto}
            >
              <View style={styles.photoButtonInner}>
                <Ionicons name="camera" size={24} color="#0F172A" />
              </View>
            </Pressable>

            <Pressable
              style={({ pressed }) => [
                styles.recordButton,
                cameraState.isRecording && styles.recordButtonActive,
                !isConnected && styles.disabledOpacity,
                pressed && isConnected && styles.buttonPressed,
              ]}
              disabled={!isConnected}
              onPress={toggleRecording}
            >
              <View
                style={
                  cameraState.isRecording
                    ? styles.recordStopSquare
                    : styles.recordDotCircle
                }
              />
            </Pressable>
          </View>

          {/* Resolution Quick Button */}
          <Pressable
            style={[styles.thumbSlot, !isConnected && styles.disabledOpacity]}
            disabled={!isConnected}
            onPress={() => setResolutionOpen(true)}
          >
            <Ionicons name="settings-outline" size={22} color="#CBD5E1" />
          </Pressable>
        </View>
      </View>

      {/* Modals */}
      <ControlsModal
        visible={controlsOpen}
        controls={cameraState.controls}
        autoFocusSupported={cameraState.autoFocusSupported}
        autoFocusEnabled={cameraState.autoFocusEnabled}
        onSetControl={updateControl}
        onSetAutoFocus={toggleAutoFocus}
        onReset={resetControls}
        onClose={() => setControlsOpen(false)}
      />

      <ResolutionModal
        visible={resolutionOpen}
        resolutions={cameraState.supportedResolutions}
        currentWidth={cameraState.width}
        currentHeight={cameraState.height}
        currentFormat={cameraState.frameFormat}
        isRecording={cameraState.isRecording}
        onSelect={(option) => {
          setResolutionOpen(false);
          selectResolution(option);
        }}
        onClose={() => setResolutionOpen(false)}
      />

      <CapturePreviewModal
        item={previewOpen ? lastCapture : null}
        onClose={() => setPreviewOpen(false)}
      />
    </View>
  );
}

interface QuickActionProps {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  active?: boolean;
  disabled?: boolean;
  onPress: () => void;
}

function QuickAction({ icon, label, active, disabled, onPress }: QuickActionProps) {
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.quickBtn,
        active && styles.quickBtnActive,
        disabled && styles.disabledOpacity,
        pressed && !disabled && styles.quickBtnPressed,
      ]}
    >
      <Ionicons
        name={icon}
        size={18}
        color={active ? '#38BDF8' : '#E2E8F0'}
      />
      <Text style={[styles.quickLabel, active && styles.quickLabelActive]}>
        {label}
      </Text>
    </Pressable>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <EndoscopeScreen />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000',
  },
  viewport: {
    flex: 1,
    backgroundColor: '#000',
  },
  cameraView: {
    flex: 1,
  },
  emptyOverlay: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
    backgroundColor: 'rgba(2, 6, 23, 0.88)',
  },
  emptyCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#0F172A',
    borderRadius: 20,
    padding: 22,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#1E293B',
    gap: 12,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    color: '#F8FAFC',
    fontSize: 19,
    fontWeight: '700',
  },
  emptyBody: {
    color: '#94A3B8',
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  primaryBtn: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#38BDF8',
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 12,
  },
  primaryBtnText: {
    color: '#0F172A',
    fontSize: 14,
    fontWeight: '700',
  },
  secondaryBtn: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#1E293B',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#334155',
  },
  secondaryBtnText: {
    color: '#38BDF8',
    fontSize: 14,
    fontWeight: '600',
  },
  deviceList: {
    width: '100%',
    marginTop: 4,
    gap: 8,
  },
  deviceListLabel: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  deviceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#1E293B',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  deviceName: {
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '600',
  },
  deviceMeta: {
    color: '#94A3B8',
    fontSize: 11,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  connectPill: {
    backgroundColor: '#38BDF8',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  connectPillText: {
    color: '#0F172A',
    fontSize: 12,
    fontWeight: '700',
  },
  topHud: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: 'rgba(15, 23, 42, 0.82)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.2)',
    maxWidth: '46%',
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusText: {
    color: '#F8FAFC',
    fontSize: 12,
    fontWeight: '600',
  },
  topRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  recPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(220, 38, 38, 0.9)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  recDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#FFF',
  },
  recText: {
    color: '#FFF',
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  resPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(15, 23, 42, 0.82)',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.2)',
  },
  resText: {
    color: '#E2E8F0',
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  iconPill: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(15, 23, 42, 0.82)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.2)',
  },
  toastWrap: {
    position: 'absolute',
    alignSelf: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.94)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#334155',
  },
  toastText: {
    color: '#F8FAFC',
    fontSize: 12,
    fontWeight: '600',
  },
  bottomDock: {
    backgroundColor: 'rgba(2, 6, 23, 0.9)',
    paddingTop: 12,
    paddingHorizontal: 16,
    borderTopWidth: 1,
    borderColor: 'rgba(30, 41, 59, 0.9)',
    gap: 14,
  },
  quickStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 6,
  },
  quickBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#1E293B',
    gap: 3,
  },
  quickBtnActive: {
    borderColor: '#38BDF8',
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
  },
  quickBtnPressed: {
    backgroundColor: '#1E293B',
  },
  quickLabel: {
    color: '#CBD5E1',
    fontSize: 11,
    fontWeight: '600',
  },
  quickLabelActive: {
    color: '#38BDF8',
  },
  shutterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
  },
  thumbSlot: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  thumbImage: {
    width: '100%',
    height: '100%',
  },
  thumbVideo: {
    width: '100%',
    height: '100%',
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  captureButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 20,
  },
  photoButton: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 3,
    borderColor: '#F8FAFC',
    padding: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoButtonInner: {
    width: '100%',
    height: '100%',
    borderRadius: 30,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  recordButton: {
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 3,
    borderColor: '#EF4444',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
  },
  recordButtonActive: {
    backgroundColor: 'rgba(239, 68, 68, 0.25)',
  },
  recordDotCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#EF4444',
  },
  recordStopSquare: {
    width: 20,
    height: 20,
    borderRadius: 4,
    backgroundColor: '#EF4444',
  },
  disabledOpacity: {
    opacity: 0.4,
  },
  buttonPressed: {
    transform: [{ scale: 0.94 }],
  },
});
