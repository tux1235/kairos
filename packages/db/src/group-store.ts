import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

/**
 * Mirrors `app_group`, `membership` and `resource` (`0014_group_membership_resource.sql`, #360):
 * a school, club or team, the people on its roster and its rooms.
 */
export interface Group {
  id: string;
  name: string;
  created_at: string;
}

export interface Member {
  id: string;
  /** Set only for a person with a Kairos account; most of a roster has none. */
  user_id: string | null;
  name: string;
  /** Lower-case, and one person per address within a group. */
  email: string | null;
  role: string;
  attributes: Record<string, string>;
}

export type NewMember = Omit<Member, 'id' | 'user_id'>;

/** Named for the table's role here; the solver contract's `Resource` is what it becomes. */
export interface GroupResource {
  id: string;
  name: string;
  class: string;
  capacity: number;
}

export type NewGroupResource = Omit<GroupResource, 'id'>;

/**
 * Scoped by the token the store was made with; RLS (0014) limits every call to groups the caller
 * created. A group id that is not the caller's reads as no group at all: `getGroup` answers
 * `undefined`, and the member and resource calls see nothing.
 */
export interface GroupStore {
  createGroup(name: string): Promise<Group>;
  /** Oldest first. */
  listGroups(): Promise<Group[]>;
  getGroup(id: string): Promise<Group | undefined>;
  /** In roster order: the order they were added. */
  listMembers(groupId: string): Promise<Member[]>;
  addMembers(groupId: string, people: NewMember[]): Promise<Member[]>;
  listResources(groupId: string): Promise<GroupResource[]>;
  createResource(groupId: string, resource: NewGroupResource): Promise<GroupResource>;
}

const GROUP_COLUMNS = 'id, name, created_at';
const MEMBER_COLUMNS = 'id, user_id, name, email, role, attributes';
const RESOURCE_COLUMNS = 'id, name, class, capacity';

// Rows are copied field by field, so a caller never gets a column it did not ask for.
const groupOf = ({ id, name, created_at }: Group): Group => ({ id, name, created_at });
const memberOf = ({ id, user_id, name, email, role, attributes }: Member): Member => ({
  id,
  user_id,
  name,
  email,
  role,
  attributes,
});
const resourceOf = (row: GroupResource): GroupResource => ({
  id: row.id,
  name: row.name,
  class: row.class,
  capacity: row.capacity,
});

/** The dev-mode counterpart (no Supabase configured): one process-local set of groups. */
export function createInMemoryGroupStore(): GroupStore {
  const groups: Group[] = [];
  const members = new Map<string, Member[]>();
  const resources = new Map<string, GroupResource[]>();

  return {
    async createGroup(name) {
      const group = { id: randomUUID(), name, created_at: new Date().toISOString() };
      groups.push(group);
      return { ...group };
    },
    async listGroups() {
      return groups.map(groupOf);
    },
    async getGroup(id) {
      const group = groups.find((candidate) => candidate.id === id);
      return group && groupOf(group);
    },
    async listMembers(groupId) {
      return (members.get(groupId) ?? []).map(memberOf);
    },
    async addMembers(groupId, people) {
      const added = people.map((person) => ({ id: randomUUID(), user_id: null, ...person }));
      members.set(groupId, [...(members.get(groupId) ?? []), ...added]);
      return added.map(memberOf);
    },
    async listResources(groupId) {
      return (resources.get(groupId) ?? []).map(resourceOf);
    },
    async createResource(groupId, resource) {
      const created = { id: randomUUID(), ...resource };
      resources.set(groupId, [...(resources.get(groupId) ?? []), created]);
      return resourceOf(created);
    },
  };
}

/** Supabase-backed, scoped to the caller's access token, as `createSupabaseEventStore` is. */
export function createSupabaseGroupStore(
  url: string,
  anonKey: string,
  accessToken: string,
): GroupStore {
  const client = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  return {
    async createGroup(name) {
      // `created_by` is the column's default, `auth.uid()`.
      const { data, error } = await client
        .from('app_group')
        .insert({ name })
        .select(GROUP_COLUMNS)
        .single();
      if (error) throw new Error(error.message);
      return groupOf(data as Group);
    },
    async listGroups() {
      const { data, error } = await client
        .from('app_group')
        .select(GROUP_COLUMNS)
        .order('created_at', { ascending: true });
      if (error) throw new Error(error.message);
      return ((data ?? []) as Group[]).map(groupOf);
    },
    async getGroup(id) {
      const { data, error } = await client
        .from('app_group')
        .select(GROUP_COLUMNS)
        .eq('id', id)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data ? groupOf(data as Group) : undefined;
    },
    async listMembers(groupId) {
      const { data, error } = await client
        .from('membership')
        .select(MEMBER_COLUMNS)
        .eq('group_id', groupId)
        .order('created_at', { ascending: true });
      if (error) throw new Error(error.message);
      return ((data ?? []) as Member[]).map(memberOf);
    },
    async addMembers(groupId, people) {
      if (people.length === 0) return [];
      // One insert: a roster lands whole or not at all.
      const { data, error } = await client
        .from('membership')
        .insert(people.map((person) => ({ group_id: groupId, ...person })))
        .select(MEMBER_COLUMNS);
      if (error) throw new Error(error.message);
      return ((data ?? []) as Member[]).map(memberOf);
    },
    async listResources(groupId) {
      const { data, error } = await client
        .from('resource')
        .select(RESOURCE_COLUMNS)
        .eq('group_id', groupId)
        .order('created_at', { ascending: true });
      if (error) throw new Error(error.message);
      return ((data ?? []) as GroupResource[]).map(resourceOf);
    },
    async createResource(groupId, resource) {
      const { data, error } = await client
        .from('resource')
        .insert({ group_id: groupId, ...resource })
        .select(RESOURCE_COLUMNS)
        .single();
      if (error) throw new Error(error.message);
      return resourceOf(data as GroupResource);
    },
  };
}
