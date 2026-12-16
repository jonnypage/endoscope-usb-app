import React from 'react';
import {
  Image,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export type CapturedItem =
  | {
      kind: 'photo';
      uri: string;
      fileName: string;
      width: number;
      height: number;
    }
  | {
      kind: 'video';
      uri: string;
      fileName: string;
      width: number;
      height: number;
      durationMs: number;
    };

interface CapturePreviewModalProps {
  item: CapturedItem | null;
  onClose: () => void;
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function CapturePreviewModal({ item, onClose }: CapturePreviewModalProps) {
  if (!item) return null;

  const openInSystemGallery = () => {
    Linking.openURL(item.uri).catch(() => {});
  };

  return (
    <Modal visible={Boolean(item)} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.container}>
        <View style={styles.topBar}>
          <View>
            <Text style={styles.fileName}>{item.fileName}</Text>
            <Text style={styles.meta}>
              {item.width} × {item.height}
              {item.kind === 'video' ? ` • ${formatDuration(item.durationMs)}` : ''}
            </Text>
          </View>
          <Pressable onPress={onClose} style={styles.closeBtn} hitSlop={10}>
            <Ionicons name="close" size={24} color="#F8FAFC" />
          </Pressable>
        </View>

        <View style={styles.body}>
          {item.kind === 'photo' ? (
            <Image
              source={{ uri: item.uri }}
              style={styles.photo}
              resizeMode="contain"
            />
          ) : (
            <View style={styles.videoCard}>
              <Ionicons name="videocam" size={48} color="#38BDF8" />
              <Text style={styles.videoTitle}>Video Saved to Gallery</Text>
              <Text style={styles.videoSub}>
                Saved in Movies/EndoscopeCamera ({formatDuration(item.durationMs)})
              </Text>
              <Pressable onPress={openInSystemGallery} style={styles.openBtn}>
                <Ionicons name="play-circle-outline" size={20} color="#0F172A" />
                <Text style={styles.openBtnText}>Open in Video Player</Text>
              </Pressable>
            </View>
          )}
        </View>

        <View style={styles.footer}>
          <Text style={styles.savedPath}>
            Saved to Android Gallery (
            {item.kind === 'photo'
              ? 'Pictures/EndoscopeCamera'
              : 'Movies/EndoscopeCamera'}
            )
          </Text>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#020617',
    justifyContent: 'space-between',
    paddingVertical: 36,
    paddingHorizontal: 16,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  fileName: {
    color: '#F8FAFC',
    fontSize: 15,
    fontWeight: '700',
  },
  meta: {
    color: '#94A3B8',
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginVertical: 16,
  },
  photo: {
    width: '100%',
    height: '100%',
    borderRadius: 12,
  },
  videoCard: {
    width: '100%',
    padding: 28,
    borderRadius: 18,
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#1E293B',
    alignItems: 'center',
    gap: 10,
  },
  videoTitle: {
    color: '#F8FAFC',
    fontSize: 18,
    fontWeight: '700',
  },
  videoSub: {
    color: '#94A3B8',
    fontSize: 13,
    textAlign: 'center',
  },
  openBtn: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#38BDF8',
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 12,
  },
  openBtnText: {
    color: '#0F172A',
    fontSize: 14,
    fontWeight: '700',
  },
  footer: {
    alignItems: 'center',
  },
  savedPath: {
    color: '#64748B',
    fontSize: 12,
  },
});
