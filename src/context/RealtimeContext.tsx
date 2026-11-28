'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { api } from '../lib/api';
import type { NotificationRecord } from '../shared/types';
import { useAuth } from './AuthContext';

export type ClinicRealtimeEventName =
  | 'new_appointment'
  | 'appointment_updated'
  | 'appointment_cancelled'
  | 'patient_registered'
  | 'patient_deleted'
  | 'queue_updated'
  | 'patient_called'
  | 'consultation_started'
  | 'consultation_completed'
  | 'whatsapp_booking_received'
  | 'whatsapp_message_received'
  | 'notification_received'
  | 'patient_sent_to_doctor'
  | 'doctor_patient_received'
  | 'doctor_consultation_started'
  | 'doctor_consultation_completed'
  | 'appointment_status_updated'
  | 'patient_notification_created'
  | 'patient_notification_acknowledged';

type EventListener = (payload: any) => void;

interface RealtimeContextValue {
  connected: boolean;
  notifications: NotificationRecord[];
  pendingArrivals: NotificationRecord[];
  unreadCount: number;
  acknowledgeArrival: (notificationId: string) => Promise<void>;
  markAllRead: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  subscribe: (event: ClinicRealtimeEventName, listener: EventListener) => () => void;
}

const RealtimeContext = createContext<RealtimeContextValue | null>(null);

export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const { user, token } = useAuth();
  const [connected, setConnected] = useState(false);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [pendingArrivals, setPendingArrivals] = useState<NotificationRecord[]>([]);
  const listenersRef = useRef<Map<ClinicRealtimeEventName, Set<EventListener>>>(new Map());
  const socketRef = useRef<Socket | null>(null);

  const emitLocal = useCallback((event: ClinicRealtimeEventName, payload: any) => {
    const set = listenersRef.current.get(event);
    if (set) {
      for (const fn of set) {
        try {
          fn(payload);
        } catch {
          // ignore subscriber errors
        }
      }
    }
  }, []);

  const refreshNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const res = await api.get<{ notifications: NotificationRecord[]; pendingArrivals: NotificationRecord[] }>('/notifications');
      setNotifications(res.data.notifications || []);
      setPendingArrivals(res.data.pendingArrivals || []);
    } catch {
      // ignore
    }
  }, [user]);

  useEffect(() => {
    if (!user || !token) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      setConnected(false);
      setNotifications([]);
      setPendingArrivals([]);
      return;
    }

    refreshNotifications();

    const socket = io({
      path: '/socket.io',
      auth: { token },
      withCredentials: true,
      reconnection: true,
      reconnectionDelay: 1000,
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      refreshNotifications();
    });

    socket.on('disconnect', () => {
      setConnected(false);
    });

    socket.on('doctor_pending_arrivals_sync', (arrivals: NotificationRecord[]) => {
      if (!Array.isArray(arrivals)) return;
      setPendingArrivals(arrivals);
    });

    socket.on('patient_notification_created', (notif: NotificationRecord) => {
      // Deduplicate by id so reconnects/retries never create duplicate popups
      setPendingArrivals((prev) => (prev.some((n) => n.id === notif.id) ? prev : [notif, ...prev]));
      setNotifications((prev) => (prev.some((n) => n.id === notif.id) ? prev : [notif, ...prev]));
      emitLocal('patient_notification_created', notif);
    });

    socket.on('patient_notification_acknowledged', (notif: NotificationRecord) => {
      setPendingArrivals((prev) => prev.filter((n) => n.id !== notif.id));
      setNotifications((prev) => prev.map((n) => (n.id === notif.id ? notif : n)));
      emitLocal('patient_notification_acknowledged', notif);
    });

    socket.on('patient_deleted', (payload: any) => {
      refreshNotifications();
      emitLocal('patient_deleted', payload);
    });

    socket.on('notification_received', (notif: NotificationRecord) => {
      setNotifications((prev) => (prev.some((n) => n.id === notif.id) ? prev : [notif, ...prev]));
      emitLocal('notification_received', notif);
    });

    const passthroughEvents: ClinicRealtimeEventName[] = [
      'new_appointment',
      'appointment_updated',
      'appointment_cancelled',
      'patient_registered',
      'queue_updated',
      'patient_called',
      'consultation_started',
      'consultation_completed',
      'whatsapp_booking_received',
      'whatsapp_message_received',
      'patient_sent_to_doctor',
      'doctor_patient_received',
      'doctor_consultation_started',
      'doctor_consultation_completed',
      'appointment_status_updated',
    ];

    for (const ev of passthroughEvents) {
      socket.on(ev, (payload: any) => {
        emitLocal(ev, payload);
      });
    }

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [user, token, refreshNotifications, emitLocal]);

  const acknowledgeArrival = useCallback(async (notificationId: string) => {
    setPendingArrivals((prev) => prev.filter((n) => n.id !== notificationId));
    try {
      await api.post(`/notifications/${notificationId}/acknowledge`);
    } catch {
      // refresh on failure
      refreshNotifications();
    }
  }, [refreshNotifications]);

  const markAllRead = useCallback(async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    try {
      await api.post('/notifications/mark-read');
    } catch {
      // ignore
    }
  }, []);

  const subscribe = useCallback((event: ClinicRealtimeEventName, listener: EventListener) => {
    let set = listenersRef.current.get(event);
    if (!set) {
      set = new Set();
      listenersRef.current.set(event, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
    };
  }, []);

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <RealtimeContext.Provider
      value={{
        connected,
        notifications,
        pendingArrivals,
        unreadCount,
        acknowledgeArrival,
        markAllRead,
        refreshNotifications,
        subscribe,
      }}
    >
      {children}
    </RealtimeContext.Provider>
  );
}

export function useRealtime(): RealtimeContextValue {
  const ctx = useContext(RealtimeContext);
  if (!ctx) throw new Error('useRealtime must be used inside RealtimeProvider');
  return ctx;
}
