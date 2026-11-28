'use client';

import { useCallback, useEffect, useState } from 'react';
import { Area, AreaChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Download, FileSpreadsheet } from 'lucide-react';
import { ClinicShell } from '../../components/ClinicShell';
import { useRealtime } from '../../context/RealtimeContext';
import { api, extractErrorMessage } from '../../lib/api';
import { downloadFinancialReportPdf, downloadPaymentsCsv } from '../../lib/pdf';
import type { PaymentRecord } from '../../shared/types';

interface FinancialSummary {
  totalRevenue: number;
  consultationRevenue: number;
  pharmacyRevenue: number;
  dailyRevenue: number;
  monthlyRevenue: number;
  yearlyRevenue: number;
  pendingAmount: number;
  transactionCount: number;
}

interface RevenueSeriesPoint {
  date: string;
  consultation: number;
  pharmacy: number;
  total: number;
}

export function FinancialAnalyticsPage() {
  const { subscribe } = useRealtime();
  const [clinicName, setClinicName] = useState('Savani Clinic');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [summary, setSummary] = useState<FinancialSummary>({
    totalRevenue: 0,
    consultationRevenue: 0,
    pharmacyRevenue: 0,
    dailyRevenue: 0,
    monthlyRevenue: 0,
    yearlyRevenue: 0,
    pendingAmount: 0,
    transactionCount: 0,
  });
  const [series, setSeries] = useState<RevenueSeriesPoint[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (fromDate) qs.set('fromDate', fromDate);
      if (toDate) qs.set('toDate', toDate);
      const res = await api.get(`/analytics/financial?${qs.toString()}`);
      if (res.data.clinicName) setClinicName(res.data.clinicName);
      setSummary(res.data.summary);
      setSeries(res.data.revenueSeries || []);
      setPayments(res.data.payments || []);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load financial analytics'));
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate]);

  useEffect(() => {
    loadAnalytics();
    return subscribe('consultation_completed', loadAnalytics);
  }, [loadAnalytics, subscribe]);

  const handleMarkPaid = async (id: string) => {
    try {
      await api.patch(`/analytics/payments/${id}`, { status: 'PAID' });
      await loadAnalytics();
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to update payment status'));
    }
  };

  return (
    <ClinicShell title="Financial Analytics">
      <div className="space-y-6">
        {error && <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#E16B6B]">{error}</div>}

        {/* Filter & Export Bar */}
        <div className="bg-white border border-[#E9EEF4] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <span className="font-medium text-[#526075]">Date Range:</span>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="px-2.5 py-1.5 border border-[#E9EEF4] rounded-lg font-mono"
            />
            <span className="text-[#8792A2]">to</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="px-2.5 py-1.5 border border-[#E9EEF4] rounded-lg font-mono"
            />
            {(fromDate || toDate) && (
              <button
                type="button"
                onClick={() => {
                  setFromDate('');
                  setToDate('');
                }}
                className="text-[#3978C5] underline"
              >
                Reset
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => downloadPaymentsCsv(payments)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-[#E9EEF4] text-[#253247] rounded-lg hover:bg-[#F7F9FC]"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#2DA77A]" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() =>
                downloadFinancialReportPdf(
                  summary,
                  payments,
                  clinicName,
                  fromDate || toDate ? `${fromDate || '...'} to ${toDate || '...'}` : 'All Dates'
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#3978C5] text-white rounded-lg hover:bg-[#2F66AA]"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download PDF Report</span>
            </button>
          </div>
        </div>

        {/* Revenue Metrics (Real DB Transactions Only) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-[#E9EEF4] rounded-xl p-4">
            <p className="text-xs text-[#8792A2]">Total Collected Revenue</p>
            <p className="text-2xl font-semibold text-[#253247] font-mono tabular-nums mt-1">
              INR {summary.totalRevenue.toFixed(2)}
            </p>
            <p className="text-xs text-[#8792A2] mt-1">From {summary.transactionCount} recorded receipts</p>
          </div>
          <div className="bg-white border border-[#E9EEF4] rounded-xl p-4">
            <p className="text-xs text-[#8792A2]">Consultation Revenue</p>
            <p className="text-2xl font-semibold text-[#3978C5] font-mono tabular-nums mt-1">
              INR {summary.consultationRevenue.toFixed(2)}
            </p>
            <p className="text-xs text-[#8792A2] mt-1">Today: INR {summary.dailyRevenue.toFixed(2)}</p>
          </div>
          <div className="bg-white border border-[#E9EEF4] rounded-xl p-4">
            <p className="text-xs text-[#8792A2]">Pharmacy Revenue</p>
            <p className="text-2xl font-semibold text-[#2DA77A] font-mono tabular-nums mt-1">
              INR {summary.pharmacyRevenue.toFixed(2)}
            </p>
            <p className="text-xs text-[#8792A2] mt-1">This Month: INR {summary.monthlyRevenue.toFixed(2)}</p>
          </div>
          <div className="bg-white border border-[#E9EEF4] rounded-xl p-4">
            <p className="text-xs text-[#8792A2]">Pending Payments</p>
            <p className="text-2xl font-semibold text-[#E9A23B] font-mono tabular-nums mt-1">
              INR {summary.pendingAmount.toFixed(2)}
            </p>
            <p className="text-xs text-[#8792A2] mt-1">Yearly Total: INR {summary.yearlyRevenue.toFixed(2)}</p>
          </div>
        </div>

        {/* Revenue Trend Chart */}
        <div className="bg-white border border-[#E9EEF4] rounded-xl p-5">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-[#253247]">Revenue Trend</h2>
            <p className="text-xs text-[#8792A2]">Consultation vs Pharmacy collected revenue by date</p>
          </div>
          <div className="h-64 w-full">
            {series.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-[#8792A2]">
                No paid transactions in selected range yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={series}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E9EEF4" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#8792A2' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#8792A2' }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Area
                    type="monotone"
                    dataKey="consultation"
                    name="Consultation"
                    stroke="#3978C5"
                    fill="#3978C5"
                    fillOpacity={0.15}
                  />
                  <Area
                    type="monotone"
                    dataKey="pharmacy"
                    name="Pharmacy"
                    stroke="#2DA77A"
                    fill="#2DA77A"
                    fillOpacity={0.15}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Payment Transactions Ledger */}
        <div className="bg-white border border-[#E9EEF4] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E9EEF4]">
            <h2 className="text-base font-semibold text-[#253247]">Payment Transactions</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E9EEF4] bg-[#F7F9FC] text-[11px] font-semibold text-[#8792A2] uppercase tracking-wider">
                  <th className="py-3 px-4">Receipt #</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Patient</th>
                  <th className="py-3 px-4">Method</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EEF4] text-sm">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-sm text-[#8792A2]">
                      Loading transactions...
                    </td>
                  </tr>
                ) : payments.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-sm text-[#8792A2]">
                      No financial transactions recorded yet.
                    </td>
                  </tr>
                ) : (
                  payments.map((p) => (
                    <tr key={p.id} className="hover:bg-[#F7F9FC]/70">
                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-[#3978C5]">{p.receiptNumber}</td>
                      <td className="py-3 px-4 font-mono tabular-nums text-xs">{p.date}</td>
                      <td className="py-3 px-4 text-xs text-[#526075]">{p.category}</td>
                      <td className="py-3 px-4 text-xs font-medium text-[#253247]">{p.patientName || 'Walk-in'}</td>
                      <td className="py-3 px-4 text-xs text-[#526075]">{p.method}</td>
                      <td className="py-3 px-4">
                        <span
                          className={`text-xs font-medium ${
                            p.status === 'PAID'
                              ? 'text-[#2DA77A]'
                              : p.status === 'PENDING'
                              ? 'text-[#E9A23B]'
                              : 'text-[#E16B6B]'
                          }`}
                        >
                          {p.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold">
                        INR {p.amount.toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {p.status === 'PENDING' && (
                          <button
                            type="button"
                            onClick={() => handleMarkPaid(p.id)}
                            className="px-2.5 py-1 text-xs font-medium bg-[#2DA77A] text-white rounded-md hover:bg-[#248F68]"
                          >
                            Mark Paid
                          </button>
                        )}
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
