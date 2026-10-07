# ADR-028 — Task groups

- **Status:** Accepted — signed by Dev A, Dev B and Dev C on 2026-10-07 (on #537, relayed by the owner)
- **Date:** 2026-10-07
- **Deciders:** Dev A, Dev B, Dev C
- **Related:** SSD §5.1 (FR-14), §6.4, ADR-022, issues #537, #535

## Context

After using the Tasks tab, the owner asked (2026-10-07) that "tasks should be able to be put into
groups, each group should have the ability to be deleted or renamed". FR-14 says nothing about
groups, and ADR-022 kept `task` to the smallest FR-14 needs, with no lists. A group is stored
data, so it needs a table, a migration all three sign, and sync rules.

## Decision

1. **FR-14 gains task groups:** named, owner-made groups a task can be put in. Each can be
   renamed or deleted. This is an amendment by the owner, not new deferred scope.
2. **`task_group`:** `id, owner_id, name, position, created_at`. It belongs to its owner alone,
   under the same RLS as `task`, and is replicated like `task`. `position` orders the groups on
   the Tasks tab.
3. **`task.group_id?`** references `task_group (id)`. A task is in at most one group.
4. **Deleting a group keeps its tasks** (`on delete set null`, the owner's decision). They fall
   back to the Tasks tab's date groups (Overdue, Today, dates, No date). The delete sheet says how
   many tasks stay.
5. Never synced to a provider, as with `task`. No REST route and no `openapi.yaml` change: the
   client writes through PowerSync as it does for tasks.

Dev B settles the migration's exact columns, constraints and sync-stream definitions within this
shape. A change outside it comes back to all three.

## Why

The owner asked for a group to be renamed and deleted, so a group needs its own row. A free-text
label on `task` couldn't be renamed in one place. Keeping tasks on delete follows ADR-022's rule
that nothing a person wrote disappears as a side effect.

## Trade-offs accepted

- One group per task, not tags. A task that belongs in two groups goes in one.
- Groups are flat: no nesting, colour or sharing.
- How groups sit beside the date groups on the Tasks tab is Dev A's design work (through
  Impeccable), done once the data exists.

## Revisit condition

Revisit if people are found filing the same task in two groups, which would mean tags. Revisit
too if a group needs to be shared with someone, which would mean a group outside its owner's
RLS.

## Consequences

- SSD §5.1 (FR-14) and §6.4 are amended in the same PR.
- Dev B: the migration, RLS and the sync stream, then the steps to make it live (apply, deploy
  the streams, check the replication publication covers `task_group`).
- Dev A: declare `task_group` and `task.group_id` in the device schema, then the Tasks tab's
  groups with rename and delete, and choosing a group in the task sheet.
