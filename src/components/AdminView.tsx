import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Shield, Sliders } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { RoleCode, RoleDetail, SystemPolicies, UserProfile } from '../types';
import { ROLE_LABELS } from '../lib/formatters';

interface AdminUserRow extends UserProfile {
  roles: RoleCode[];
}

export const AdminView: React.FC = () => {
  const { apiFetch, profile, policies, refreshSession } = useAuth();
  const [tab, setTab] = useState<'users' | 'pending_decisions'>('users');
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [availableRoles, setAvailableRoles] = useState<RoleDetail[]>([]);
  const [draftPolicies, setDraftPolicies] = useState<SystemPolicies | null>(
    policies
  );
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{
        users: AdminUserRow[];
        availableRoles: RoleDetail[];
      }>('/api/admin/users');
      setUsers(data.users || []);
      setAvailableRoles(data.availableRoles || []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'ไม่สามารถโหลดรายชื่อผู้ใช้ได้'
      );
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  useEffect(() => {
    if (policies) setDraftPolicies(policies);
  }, [policies]);

  const toggleUserRole = async (user: AdminUserRow, roleCode: RoleCode) => {
    setMessage(null);
    setError(null);
    const has = user.roles.includes(roleCode);
    const nextRoles = has
      ? user.roles.filter((r) => r !== roleCode)
      : [...user.roles, roleCode];

    try {
      await apiFetch(`/api/admin/users/${user.id}/roles`, {
        method: 'PATCH',
        body: JSON.stringify({ roles: nextRoles }),
      });
      setMessage(`อัปเดตสิทธิ์ของ ${user.fullName} เรียบร้อยแล้ว`);
      await Promise.all([loadUsers(), refreshSession()]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'ไม่สามารถอัปเดตสิทธิ์ได้'
      );
    }
  };

  const toggleUserActive = async (user: AdminUserRow) => {
    setMessage(null);
    setError(null);
    try {
      await apiFetch(`/api/admin/users/${user.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !user.isActive }),
      });
      await loadUsers();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'ไม่สามารถเปลี่ยนสถานะผู้ใช้ได้'
      );
    }
  };

  const savePolicies = async () => {
    if (!draftPolicies) return;
    setMessage(null);
    setError(null);
    try {
      await apiFetch('/api/policies', {
        method: 'PATCH',
        body: JSON.stringify({ policies: draftPolicies }),
      });
      await refreshSession();
      setMessage('บันทึกการตั้งค่านโยบายระบบ (Draft Policy) เรียบร้อยแล้ว');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'ไม่สามารถบันทึกนโยบายได้'
      );
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#2E3192] dark:text-[#FFFFFF]">
            การจัดการผู้ใช้ สิทธิ์ (RBAC) และ Pending Decisions
          </h1>
          <p className="text-sm text-[#1F2937]/80 dark:text-white/80 mt-0.5">
            กำหนดสิทธิ์ผู้ใช้งานทั้ง 6 กลุ่ม และจัดการเงื่อนไขนโยบายที่รอการยืนยันร่วมกับอาจารย์ที่ปรึกษา
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#E6F8FD]/70 dark:bg-[#2E3192]/50 rounded-2xl w-fit overflow-x-auto max-w-full">
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-xl transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'users'
                ? 'bg-[#2E3192] dark:bg-[#00B5E2] text-[#FFFFFF] shadow-sm'
                : 'text-[#1F2937]/75 dark:text-white/75 hover:text-[#2E3192] dark:hover:text-[#FFFFFF]'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            ผู้ใช้ &amp; สิทธิ์ 6 บทบาท
          </button>
          <button
            type="button"
            onClick={() => setTab('pending_decisions')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-xl transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'pending_decisions'
                ? 'bg-[#2E3192] dark:bg-[#00B5E2] text-[#FFFFFF] shadow-sm'
                : 'text-[#1F2937]/75 dark:text-white/75 hover:text-[#2E3192] dark:hover:text-[#FFFFFF]'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            Pending Decisions (รออ.ยืนยัน)
          </button>
        </div>
      </div>

      {message && (
        <div className="p-3.5 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 rounded-2xl text-xs font-medium text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {error && (
        <div className="p-3.5 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-2xl text-xs font-medium text-rose-900 dark:text-rose-200">
          {error}
        </div>
      )}

      {tab === 'users' ? (
        <div className="aurora-glass rounded-3xl overflow-x-auto">
          {loading ? (
            <div className="p-10 text-center text-sm text-[#1F2937]/70 dark:text-white/75">
              กำลังโหลดรายชื่อผู้ใช้...
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-[#E6F8FD]/70 dark:bg-[#25277A]/80 text-[#2E3192] dark:text-[#FFFFFF] border-b border-[#00B5E2]/25 dark:border-white/[0.12]">
                <tr>
                  <th className="py-3.5 px-4 font-semibold">ผู้ใช้ / อีเมล</th>
                  <th className="py-3.5 px-4 font-semibold">คณะ / ประเภท</th>
                  {(availableRoles.length > 0
                    ? availableRoles.map((r) => r.code as RoleCode)
                    : ([
                        'participant',
                        'organizer',
                        'staff',
                        'speaker',
                        'approver',
                        'admin',
                      ] as RoleCode[])
                  ).map((rc) => (
                    <th
                      key={rc}
                      className="py-3.5 px-2 font-semibold text-center whitespace-nowrap"
                    >
                      {ROLE_LABELS[rc] || rc}
                    </th>
                  ))}
                  <th className="py-3.5 px-4 font-semibold text-right">
                    สถานะ
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#00B5E2]/15 dark:divide-white/[0.08]">
                {users.map((u) => (
                  <tr
                    key={u.id}
                    className="hover:bg-[#00B5E2]/[0.06] dark:hover:bg-white/[0.06] transition-colors"
                  >
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[#1F2937] dark:text-[#FFFFFF]">
                        {u.fullName}{' '}
                        {profile?.id === u.id && (
                          <span className="text-[#2E3192] dark:text-[#00B5E2]">
                            (คุณ)
                          </span>
                        )}
                      </p>
                      <p className="text-[#1F2937]/65 dark:text-white/65">
                        {u.email}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-[#1F2937]/80 dark:text-white/80">
                      {u.faculty || '-'} · {u.accountType}
                    </td>
                    {(
                      [
                        'participant',
                        'organizer',
                        'staff',
                        'speaker',
                        'approver',
                        'admin',
                      ] as RoleCode[]
                    ).map((rc) => {
                      const checked = u.roles.includes(rc);
                      return (
                        <td key={rc} className="py-3 px-2 text-center">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleUserRole(u, rc)}
                            aria-label={`${u.fullName} - ${rc}`}
                            className="w-4 h-4 rounded border-[#00B5E2]/50 text-[#2E3192] focus:ring-[#00B5E2] cursor-pointer"
                          />
                        </td>
                      );
                    })}
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => toggleUserActive(u)}
                        className={`px-3 py-1.5 rounded-full font-medium cursor-pointer transition-colors ${
                          u.isActive
                            ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25'
                            : 'text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/15 hover:bg-rose-100 dark:hover:bg-rose-500/25'
                        }`}
                      >
                        {u.isActive ? 'ใช้งานปกติ' : 'ระงับสิทธิ์'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : (
        draftPolicies && (
          <div className="space-y-4">
            <div className="p-4 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-2xl flex items-start gap-3 text-xs text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
              <div>
                <p className="font-semibold">
                  หัวข้อ Pending Decisions (ข้อกำหนดที่รอการยืนยันกับอาจารย์)
                </p>
                <p className="mt-1 leading-relaxed">
                  ฟังก์ชันด้านล่างถูกออกแบบให้ปรับค่าได้แบบ Dynamic เพื่อไม่ให้สมมติกติกาตายตัว
                  ค่าปัจจุบันเป็น Draft Policy สำหรับทดสอบระบบและรอการยืนยันขั้นสุดท้ายจากอาจารย์
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* 1. Approval */}
              <div className="aurora-glass rounded-3xl p-6 space-y-3">
                <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                  1. Approval Workflow · รอยืนยันกับอาจารย์
                </p>
                <p className="text-xs text-[#1F2937]/80 dark:text-white/80">
                  {draftPolicies.approvalWorkflow.note}
                </p>
                <label className="flex items-center gap-2 text-xs text-[#1F2937] dark:text-white/90 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={
                      draftPolicies.approvalWorkflow
                        .requireApprovalBeforePublish
                    }
                    onChange={(e) =>
                      setDraftPolicies({
                        ...draftPolicies,
                        approvalWorkflow: {
                          ...draftPolicies.approvalWorkflow,
                          requireApprovalBeforePublish: e.target.checked,
                        },
                      })
                    }
                    className="rounded border-[#00B5E2]/50 text-[#2E3192] focus:ring-[#00B5E2]"
                  />
                  <span>บังคับให้ Approver อนุมัติก่อนเผยแพร่กิจกรรม</span>
                </label>
              </div>

              {/* 2. Speaker Scope */}
              <div className="aurora-glass rounded-3xl p-6 space-y-3">
                <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                  2. Speaker Permissions · รอยืนยันกับอาจารย์
                </p>
                <p className="text-xs text-[#1F2937]/80 dark:text-white/80">
                  {draftPolicies.speakerScope.note}
                </p>
                <label className="flex items-center gap-2 text-xs text-[#1F2937] dark:text-white/90 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={
                      draftPolicies.speakerScope
                        .speakerCanViewParticipantRoster
                    }
                    onChange={(e) =>
                      setDraftPolicies({
                        ...draftPolicies,
                        speakerScope: {
                          ...draftPolicies.speakerScope,
                          speakerCanViewParticipantRoster: e.target.checked,
                        },
                      })
                    }
                    className="rounded border-[#00B5E2]/50 text-[#2E3192] focus:ring-[#00B5E2]"
                  />
                  <span>อนุญาตให้ Speaker ดูรายชื่อผู้ลงทะเบียน</span>
                </label>
              </div>

              {/* 3. Certificate Rules */}
              <div className="aurora-glass rounded-3xl p-6 space-y-3">
                <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                  3. เงื่อนไข Certificate · รอยืนยันกับอาจารย์
                </p>
                <p className="text-xs text-[#1F2937]/80 dark:text-white/80">
                  {draftPolicies.certificateRules.note}
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-[#1F2937]/75 dark:text-white/75 mb-1">
                      ร้อยละเวลาขั้นต่ำ (%)
                    </label>
                    <input
                      type="number"
                      value={draftPolicies.certificateRules.defaultMinPercent}
                      onChange={(e) =>
                        setDraftPolicies({
                          ...draftPolicies,
                          certificateRules: {
                            ...draftPolicies.certificateRules,
                            defaultMinPercent: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full px-3 py-2 text-xs bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.18] text-[#1F2937] dark:text-[#FFFFFF] rounded-2xl font-mono focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#1F2937]/75 dark:text-white/75 mb-1">
                      หรือนาทีขั้นต่ำ (นาที)
                    </label>
                    <input
                      type="number"
                      value={draftPolicies.certificateRules.defaultMinMinutes}
                      onChange={(e) =>
                        setDraftPolicies({
                          ...draftPolicies,
                          certificateRules: {
                            ...draftPolicies.certificateRules,
                            defaultMinMinutes: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full px-3 py-2 text-xs bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.18] text-[#1F2937] dark:text-[#FFFFFF] rounded-2xl font-mono focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
                    />
                  </div>
                </div>
              </div>

              {/* 4. Waiting List */}
              <div className="aurora-glass rounded-3xl p-6 space-y-3">
                <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                  4. การเลื่อน Waiting List · รอยืนยันกับอาจารย์
                </p>
                <p className="text-xs text-[#1F2937]/80 dark:text-white/80">
                  {draftPolicies.waitingListPolicy.note}
                </p>
                <select
                  value={draftPolicies.waitingListPolicy.defaultPromotionMode}
                  onChange={(e) =>
                    setDraftPolicies({
                      ...draftPolicies,
                      waitingListPolicy: {
                        ...draftPolicies.waitingListPolicy,
                        defaultPromotionMode: e.target.value as
                          | 'manual_staff'
                          | 'auto_fifo',
                      },
                    })
                  }
                  className="w-full px-3.5 py-2 text-xs bg-[#FFFFFF] dark:bg-[#2E3192] border border-[#00B5E2]/35 dark:border-[#00B5E2]/40 text-[#1F2937] dark:text-[#FFFFFF] rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
                >
                  <option value="manual_staff">
                    เจ้าหน้าที่ตรวจสอบและกดเลื่อนคิว
                  </option>
                  <option value="auto_fifo">
                    เลื่อนคิวอัตโนมัติตามลำดับเวลา (FIFO)
                  </option>
                </select>
              </div>

              {/* 5. Notification & Domain */}
              <div className="md:col-span-2 aurora-glass rounded-3xl p-6 space-y-3">
                <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                  5. นโยบายอีเมลมหาวิทยาลัย &amp; วิธีแจ้งเตือน · รอยืนยันกับอาจารย์
                </p>
                <p className="text-xs text-[#1F2937]/80 dark:text-white/80">
                  {draftPolicies.notificationAndAuthPolicy.note}
                </p>
                <div className="flex flex-wrap items-center gap-6">
                  <label className="flex items-center gap-2 text-xs text-[#1F2937] dark:text-white/90 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={
                        draftPolicies.notificationAndAuthPolicy
                          .strictUniversityEmailDomain
                      }
                      onChange={(e) =>
                        setDraftPolicies({
                          ...draftPolicies,
                          notificationAndAuthPolicy: {
                            ...draftPolicies.notificationAndAuthPolicy,
                            strictUniversityEmailDomain: e.target.checked,
                          },
                        })
                      }
                      className="rounded border-[#00B5E2]/50 text-[#2E3192] focus:ring-[#00B5E2]"
                    />
                    <span>
                      บังคับใช้อีเมลโดเมน{' '}
                      {draftPolicies.notificationAndAuthPolicy.allowedDomains.join(
                        ', '
                      )}{' '}
                      เท่านั้นในการลงทะเบียน
                    </span>
                  </label>

                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-[#1F2937]/80 dark:text-white/80">
                      แจ้งเตือนล่วงหน้า (ชม.):
                    </span>
                    <input
                      type="number"
                      value={
                        draftPolicies.notificationAndAuthPolicy
                          .reminderHoursBeforeEvent
                      }
                      onChange={(e) =>
                        setDraftPolicies({
                          ...draftPolicies,
                          notificationAndAuthPolicy: {
                            ...draftPolicies.notificationAndAuthPolicy,
                            reminderHoursBeforeEvent: Number(e.target.value),
                          },
                        })
                      }
                      className="w-20 px-3 py-1.5 text-xs bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/35 dark:border-white/[0.18] text-[#1F2937] dark:text-[#FFFFFF] rounded-2xl font-mono focus:outline-none focus:ring-2 focus:ring-[#00B5E2]/50"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={savePolicies}
                className="px-6 py-2.5 text-xs font-semibold text-[#FFFFFF] bg-gradient-to-r from-[#2E3192] to-[#25277A] border border-[#00B5E2]/45 rounded-full shadow-md shadow-[#2E3192]/25 hover:scale-[1.01] active:scale-[0.98] transition-all duration-200 cursor-pointer"
              >
                บันทึก Draft Policy ลงฐานข้อมูล
              </button>
            </div>
          </div>
        )
      )}
    </div>
  );
};
