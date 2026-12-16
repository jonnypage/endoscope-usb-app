import React from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import {
  NativeModule,
  requireNativeViewManager,
  requireOptionalNativeModule,
} from 'expo-modules-core';

import type {
  PhotoCaptureResult,
  UsbDeviceInfo,
  UvcCameraEvents,
  UvcCameraState,
  UvcCameraViewProps,
  VideoRecordResult,
} from './UvcCamera.types';

export * from './UvcCamera.types';

declare class UvcCameraNativeModule extends NativeModule<UvcCameraEvents> {
  isUsbHostSupported(): Promise<boolean>;
  getConnectedDevices(): Promise<UsbDeviceInfo[]>;
  getState(): Promise<UvcCameraState>;
  connect(deviceId?: number | null): Promise<boolean>;
  disconnect(): Promise<void>;
  setResolution(width: number, height: number, frameFormat: number): Promise<UvcCameraState>;
  setControl(controlKey: string, value: number): Promise<UvcCameraState>;
  setAutoFocus(enabled: boolean): Promise<boolean>;
  resetControls(): Promise<UvcCameraState>;
  takePhoto(): Promise<PhotoCaptureResult>;
  startRecording(): Promise<boolean>;
  stopRecording(): Promise<VideoRecordResult | null>;
}

const nativeModule =
  Platform.OS === 'android'
    ? requireOptionalNativeModule<UvcCameraNativeModule>('UvcCamera')
    : null;

const NativeUvcCameraView =
  Platform.OS === 'android' && nativeModule
    ? requireNativeViewManager<UvcCameraViewProps>('UvcCamera')
    : null;

export function UvcCameraView(props: UvcCameraViewProps) {
  if (!NativeUvcCameraView) {
    return React.createElement(
      View,
      { style: [styles.fallback, props.style] },
      React.createElement(
        Text,
        { style: styles.fallbackText },
        'USB UVC Camera is only available on Android development builds.'
      )
    );
  }
  return React.createElement(NativeUvcCameraView, props);
}

export const UvcCamera = {
  isAvailable(): boolean {
    return nativeModule !== null;
  },

  addListener<K extends keyof UvcCameraEvents>(
    eventName: K,
    listener: UvcCameraEvents[K]
  ) {
    if (!nativeModule) {
      return { remove: () => {} };
    }
    return nativeModule.addListener(eventName, listener);
  },

  async isUsbHostSupported(): Promise<boolean> {
    if (!nativeModule) return false;
    return nativeModule.isUsbHostSupported();
  },

  async getConnectedDevices(): Promise<UsbDeviceInfo[]> {
    if (!nativeModule) return [];
    return nativeModule.getConnectedDevices();
  },

  async getState(): Promise<UvcCameraState | null> {
    if (!nativeModule) return null;
    return nativeModule.getState();
  },

  async connect(deviceId?: number | null): Promise<boolean> {
    if (!nativeModule) return false;
    return nativeModule.connect(deviceId ?? null);
  },

  async disconnect(): Promise<void> {
    if (!nativeModule) return;
    return nativeModule.disconnect();
  },

  async setResolution(
    width: number,
    height: number,
    frameFormat: number
  ): Promise<UvcCameraState | null> {
    if (!nativeModule) return null;
    return nativeModule.setResolution(width, height, frameFormat);
  },

  async setControl(controlKey: string, value: number): Promise<UvcCameraState | null> {
    if (!nativeModule) return null;
    return nativeModule.setControl(controlKey, value);
  },

  async setAutoFocus(enabled: boolean): Promise<boolean> {
    if (!nativeModule) return false;
    return nativeModule.setAutoFocus(enabled);
  },

  async resetControls(): Promise<UvcCameraState | null> {
    if (!nativeModule) return null;
    return nativeModule.resetControls();
  },

  async takePhoto(): Promise<PhotoCaptureResult> {
    if (!nativeModule) {
      throw new Error('UvcCamera native module is not available');
    }
    return nativeModule.takePhoto();
  },

  async startRecording(): Promise<boolean> {
    if (!nativeModule) return false;
    return nativeModule.startRecording();
  },

  async stopRecording(): Promise<VideoRecordResult | null> {
    if (!nativeModule) return null;
    return nativeModule.stopRecording();
  },
};

const styles = StyleSheet.create({
  fallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#000',
    padding: 24,
  },
  fallbackText: {
    color: '#94A3B8',
    textAlign: 'center',
    fontSize: 14,
  },
});
