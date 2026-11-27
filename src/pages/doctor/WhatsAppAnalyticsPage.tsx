import { useCallback, useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ClinicShell } from '../../components/ClinicShell';
import { useRealtime } from '../../context/RealtimeContext';
import { api, extractErrorMessage } from '../../lib/api';
import type { WhatsAppMessageRecord } from '../../shared/types';

export function WhatsAppAnalyticsPage() {
  const { subscribe } = useRealtime();
  const [summary, setSummary] = useState({
    totalWhatsapp: 0,
    todayWhatsapp: 0,
    weekWhatsapp: 0,
    monthWhatsapp: 0,
    confirmedWhatsapp: 0,
    cancelledWhatsapp: 0,
    totalWalkIn: 0,
    totalReceptionist: 0,
  });
  const [series, setSeries] = useState<Array<{ date: string; whatsapp: number; walkIn: number; receptionist: number }>>([]);
  const [messages, setMessages] = useState<WhatsAppMessageRecord[]>([]);
  const [statusInfo, setStatusInfo] = useState<{
    configured: boolean;
    hasAccessToken: boolean;
    hasPhoneNumberId: boolean;
    hasVerifyToken: boolean;
    hasAppSecret: boolean;
    hasGeminiKey: boolean;
    appUrl?: string | null;
  }>({
    configured: false,
    hasAccessToken: false,
    hasPhoneNumberId: false,
    hasVerifyToken: false,
    hasAppSecret: false,
    hasGeminiKey: false,
    appUrl: null,
  });
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [waAnalytics, msgRes, stRes] = await Promise.all([
        api.get('/analytics/whatsapp'),
        api.get('/whatsapp/messages?limit=50'),
        api.get('/whatsapp/status'),
      ]);
      setSummary(waAnalytics.data.summary);
      setSeries(waAnalytics.data.comparisonSeries || []);
      setMessages(msgRes.data.messages || []);
      setStatusInfo(stRes.data);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load WhatsApp analytics'));
    }
  }, []);

  useEffect(() => {
    loadData();
    const unsubBooking = subscribe('whatsapp_booking_received', loadData);
    const unsubMessage = subscribe('whatsapp_message_received', loadData);
    return () => {
      unsubBooking();
      unsubMessage();
    };
  }, [loadData, subscribe]);

  return (
    <ClinicShell title="WhatsApp AI Bot & Analytics">
      <div className="space-y-6">
        {error && <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#E16B6B]">{error}</div>}

        {/* WhatsApp Metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-[#E9EEF4] rounded-xl p-4">
            <p className="text-xs text-[#8792A2]">Total WhatsApp Bookings</p>
            <p className="text-2xl font-semibold text-[#2DA77A] tabular-nums mt-1">{summary.totalWhatsapp}</p>
            <p className="text-xs text-[#8792A2] mt-1 tabular-nums">
              Confirmed: {summary.confirmedWhatsapp} · Cancelled: {summary.cancelledWhatsapp}
            </p>
          </div>
          <div className="bg-white border border-[#E9EEF4] rounded-xl p-4">
            <p className="text-xs text-[#8792A2]">Today&apos;s WhatsApp</p>
            <p className="text-2xl font-semibold text-[#253247] tabular-nums mt-1">{summary.todayWhatsapp}</p>
            <p className="text-xs text-[#8792A2] mt-1 tabular-nums">This Week: {summary.weekWhatsapp}</p>
          </div>
          <div className="bg-white border border-[#E9EEF4] rounded-xl p-4">
            <p className="text-xs text-[#8792A2]">This Month</p>
            <p className="text-2xl font-semibold text-[#3978C5] tabular-nums mt-1">{summary.monthWhatsapp}</p>
            <p className="text-xs text-[#8792A2] mt-1 tabular-nums">Total Walk-ins: {summary.totalWalkIn}</p>
          </div>
          <div className="bg-white border border-[#E9EEF4] rounded-xl p-4">
            <p className="text-xs text-[#8792A2]">Cloud API &amp; AI Readiness</p>
            <p className={`text-sm font-semibold mt-1.5 ${statusInfo.configured ? 'text-[#2DA77A]' : 'text-[#E9A23B]'}`}>
              {statusInfo.configured ? 'Meta Cloud API Configured' : 'Webhook Env Vars Pending'}
            </p>
            <p className="text-xs text-[#8792A2] mt-1">
              Gemini AI: {statusInfo.hasGeminiKey ? 'Connected' : 'Missing Key'}
            </p>
          </div>
        </div>

        {(!statusInfo.hasGeminiKey || !statusInfo.configured) && (
          <div className="bg-white border border-[#E9EEF4] rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#253247]">Connect Doctor&apos;s WhatsApp Business Number (Meta Cloud API)</h2>
            <p className="text-xs text-[#526075]">
              WhatsApp does not connect via a SIM/phone number alone—Meta Cloud API routes messages from your clinic&apos;s WhatsApp Business number to this server. Add these secrets in AI Studio <span className="font-medium text-[#253247]">Settings → Secrets</span>, then configure your Meta Developer Webhook using your <span className="font-medium text-[#253247]">Shared/Published public URL</span> (not the login-gated dev URL):
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
              <div className="px-3 py-2 rounded-lg bg-[#F7F9FC] border border-[#E9EEF4] flex items-center justify-between">
                <span className="font-mono text-[#253247]">GEMINI_API_KEY</span>
                <span className={statusInfo.hasGeminiKey ? 'text-[#2DA77A] font-medium' : 'text-[#E16B6B] font-medium'}>
                  {statusInfo.hasGeminiKey ? 'Configured' : 'Missing'}
                </span>
              </div>
              <div className="px-3 py-2 rounded-lg bg-[#F7F9FC] border border-[#E9EEF4] flex items-center justify-between">
                <span className="font-mono text-[#253247]">WHATSAPP_ACCESS_TOKEN</span>
                <span className={statusInfo.hasAccessToken ? 'text-[#2DA77A] font-medium' : 'text-[#E9A23B] font-medium'}>
                  {statusInfo.hasAccessToken ? 'Configured' : 'Pending'}
                </span>
              </div>
              <div className="px-3 py-2 rounded-lg bg-[#F7F9FC] border border-[#E9EEF4] flex items-center justify-between">
                <span className="font-mono text-[#253247]">WHATSAPP_PHONE_NUMBER_ID</span>
                <span className={statusInfo.hasPhoneNumberId ? 'text-[#2DA77A] font-medium' : 'text-[#E9A23B] font-medium'}>
                  {statusInfo.hasPhoneNumberId ? 'Configured' : 'Pending'}
                </span>
              </div>
              <div className="px-3 py-2 rounded-lg bg-[#F7F9FC] border border-[#E9EEF4] flex items-center justify-between">
                <span className="font-mono text-[#253247]">WHATSAPP_VERIFY_TOKEN</span>
                <span className={statusInfo.hasVerifyToken ? 'text-[#2DA77A] font-medium' : 'text-[#E9A23B] font-medium'}>
                  {statusInfo.hasVerifyToken ? 'Configured' : 'Pending'}
                </span>
              </div>
              <div className="px-3 py-2 rounded-lg bg-[#F7F9FC] border border-[#E9EEF4] flex items-center justify-between">
                <span className="font-mono text-[#253247]">WHATSAPP_APP_SECRET</span>
                <span className={statusInfo.hasAppSecret ? 'text-[#2DA77A] font-medium' : 'text-[#8792A2] font-medium'}>
                  {statusInfo.hasAppSecret ? 'Configured' : 'Optional'}
                </span>
              </div>
              <div className="px-3 py-2 rounded-lg bg-[#F7F9FC] border border-[#E9EEF4] truncate">
                <span className="text-[#8792A2]">Webhook: </span>
                <span className="font-mono text-[#253247]">
                  {`${(statusInfo.appUrl || window.location.origin).replace(/\/$/, '')}/api/whatsapp/webhook`}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Chart */}
        <div className="bg-white border border-[#E9EEF4] rounded-xl p-5">
          <h2 className="text-base font-semibold text-[#253247] mb-1">WhatsApp vs Walk-in Bookings</h2>
          <p className="text-xs text-[#8792A2] mb-4">7-day clinic channel comparison</p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={series}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E9EEF4" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#8792A2' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#8792A2' }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="whatsapp" name="WhatsApp" fill="#2DA77A" radius={[4, 4, 0, 0]} />
                <Bar dataKey="walkIn" name="Walk-in" fill="#3978C5" radius={[4, 4, 0, 0]} />
                <Bar dataKey="receptionist" name="Receptionist" fill="#64A8A0" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Message Log */}
        <div className="bg-white border border-[#E9EEF4] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E9EEF4]">
            <h2 className="text-base font-semibold text-[#253247]">WhatsApp Message &amp; Delivery Log</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E9EEF4] bg-[#F7F9FC] text-[11px] font-semibold text-[#8792A2] uppercase tracking-wider">
                  <th className="py-3 px-4">Time</th>
                  <th className="py-3 px-4">Direction</th>
                  <th className="py-3 px-4">Phone</th>
                  <th className="py-3 px-4">Message</th>
                  <th className="py-3 px-4">Intent</th>
                  <th className="py-3 px-4">Delivery Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EEF4] text-xs">
                {messages.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-sm text-[#8792A2]">
                      No WhatsApp messages logged yet.
                    </td>
                  </tr>
                ) : (
                  messages.map((m) => (
                    <tr key={m.id}>
                      <td className="py-3 px-4 font-mono tabular-nums text-[#8792A2]">
                        {new Date(m.createdAt).toLocaleString()}
                      </td>
                      <td className="py-3 px-4 font-medium">{m.direction}</td>
                      <td className="py-3 px-4 font-mono">{m.direction === 'INBOUND' ? m.fromPhone : m.toPhone}</td>
                      <td className="py-3 px-4 max-w-md text-[#253247]">{m.messageText}</td>
                      <td className="py-3 px-4 font-mono text-[#8792A2]">{m.aiIntent || '—'}</td>
                      <td className="py-3 px-4">
                        <span
                          className={`font-medium ${
                            m.deliveryStatus === 'FAILED' ? 'text-[#E16B6B]' : 'text-[#2DA77A]'
                          }`}
                        >
                          {m.deliveryStatus}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </ClinicShell>
  );
}
