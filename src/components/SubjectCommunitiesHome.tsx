import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { AuthUser, SubjectRecord } from '../../shared/types';
import { apiRequest } from '../lib/api';
import { Icons } from './Icons';
import { GroupsView } from './GroupsView';

type Community = { id: string; name: string };
type Group = {
  id: string;
  name: string;
  description: string;
  community_id: string;
  community_name: string;
  posting_policy: 'members' | 'admins';
  status: string | null;
  role: string | null;
  muted: number;
  archived: number;
};

export function SubjectCommunitiesHome({
  user,
  onToast,
}: {
  user: AuthUser;
  onToast: (text: string, error?: boolean) => void;
}) {
  const [communities, setCommunities] = useState<Community[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [subjects, setSubjects] = useState<SubjectRecord[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [groupsRes, subjectsRes] = await Promise.all([
        apiRequest<{ groups: Group[]; communities: Community[] }>('/api/groups'),
        apiRequest<{ subjects: SubjectRecord[] }>('/api/resources/subjects'),
      ]);
      setGroups(groupsRes.groups);
      setCommunities(groupsRes.communities);
      setSubjects(subjectsRes.subjects);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل المجتمعات');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const subjectOrder = useMemo(() => {
    return new Map(subjects.map((subject, index) => [subject.name.trim().toLowerCase(), index]));
  }, [subjects]);

  const subjectCommunities = useMemo(() => {
    return communities
      .filter((community) => subjectOrder.has(community.name.trim().toLowerCase()))
      .sort((a, b) => {
        const aIndex = subjectOrder.get(a.name.trim().toLowerCase()) ?? 0;
        const bIndex = subjectOrder.get(b.name.trim().toLowerCase()) ?? 0;
        return aIndex - bIndex;
      });
  }, [communities, subjectOrder]);

  if (activeGroupId) {
    return (
      <GroupsView
        key={activeGroupId}
        user={user}
        initialGroupId={activeGroupId}
        onBack={() => {
          setActiveGroupId(null);
          void load();
        }}
        onToast={onToast}
      />
    );
  }

  return (
    <div className="h-full min-h-0 overflow-y-auto px-3 sm:px-4 py-4">
      {error && (
        <div role="alert" className="mb-3 p-3 rounded-xl bg-[var(--error-soft)] border border-[var(--error)]/30 text-sm text-[var(--error)]">
          {error}
          <button type="button" className="underline mr-2" onClick={() => void load()}>إعادة المحاولة</button>
        </div>
      )}

      <div className="space-y-3">
        {loading && subjectCommunities.length === 0
          ? [1, 2, 3, 4, 5, 6, 7].map((item) => (
              <div key={item} className="h-12 rounded-xl bg-[var(--accent-soft)] animate-pulse" />
            ))
          : subjectCommunities.map((community) => {
              const communityGroups = groups
                .filter((group) => group.community_id === community.id && !group.archived)
                .sort((a, b) => {
                  if (a.posting_policy === b.posting_policy) return a.name.localeCompare(b.name, 'ar');
                  return a.posting_policy === 'admins' ? -1 : 1;
                });
              const expanded = expandedId === community.id;
              return (
                <section key={community.id}>
                  <button
                    type="button"
                    onClick={() => setExpandedId(expanded ? null : community.id)}
                    aria-expanded={expanded}
                    className="w-full min-h-[48px] px-4 rounded-xl flex items-center gap-3 text-right transition-colors"
                    style={{
                      background: 'color-mix(in srgb, var(--accent) 18%, var(--bg-card))',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <Icons.ChevronDown
                      className={`w-5 h-5 text-[var(--accent)] transition-transform ${expanded ? 'rotate-180' : ''}`}
                    />
                    <span className="flex-1 truncate text-sm font-semibold">{community.name}</span>
                    <span className="w-2 h-2 rounded-[2px] bg-[var(--accent)] shrink-0" aria-hidden="true" />
                  </button>

                  {expanded && (
                    <div
                      className="mt-1 rounded-xl overflow-hidden border border-[var(--divider)]/60"
                      style={{ background: 'color-mix(in srgb, var(--accent) 30%, var(--bg-card))' }}
                    >
                      {communityGroups.map((group, index) => {
                        const approved = group.status === 'approved';
                        return (
                          <button
                            key={group.id}
                            type="button"
                            disabled={!approved}
                            onClick={() => setActiveGroupId(group.id)}
                            className={`w-full min-h-[44px] px-4 flex items-center gap-3 text-right text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-card)]/25 disabled:opacity-60 ${index > 0 ? 'border-t border-[var(--divider)]/50' : ''}`}
                          >
                            <Icons.ChevronLeft className="w-4 h-4 text-[var(--bg-card)]" />
                            <span className="flex-1 truncate">{group.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}
      </div>

      {!loading && subjectCommunities.length === 0 && !error && (
        <div className="p-6 text-center text-sm text-[var(--text-secondary)]">
          لا توجد مجتمعات مواد بعد.
        </div>
      )}
    </div>
  );
}
