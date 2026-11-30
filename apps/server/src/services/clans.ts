import { validateClanName, validateClanTag } from "@cyber-bastion/shared";

export interface ClanInfo {
  id: string;
  name: string;
  tag: string;
  owner_id: string;
  total_mmr: number;
  member_count: number;
}

export async function getClansOverview(
  db: D1Database,
  userId: string
): Promise<{ myClan: ClanInfo | null; clans: ClanInfo[] }> {
  const [user, listRes] = await Promise.all([
    db.prepare("SELECT clan_id FROM users WHERE id = ?").bind(userId).first<{ clan_id: string | null }>(),
    db
      .prepare("SELECT id, name, tag, owner_id, total_mmr, member_count FROM clans ORDER BY total_mmr DESC LIMIT 20")
      .all<ClanInfo>(),
  ]);

  let myClan: ClanInfo | null = null;
  if (user?.clan_id) {
    myClan =
      listRes.results.find((c) => c.id === user.clan_id) ??
      (await db
        .prepare("SELECT id, name, tag, owner_id, total_mmr, member_count FROM clans WHERE id = ?")
        .bind(user.clan_id)
        .first<ClanInfo>());
  }

  return { myClan, clans: listRes.results };
}

export async function createClan(
  db: D1Database,
  userId: string,
  name: string,
  tag: string
): Promise<ClanInfo> {
  const user = await db
    .prepare("SELECT mmr, clan_id FROM users WHERE id = ?")
    .bind(userId)
    .first<{ mmr: number; clan_id: string | null }>();
  if (!user) throw new Error("USER_NOT_FOUND");
  if (user.clan_id) throw new Error("ALREADY_IN_CLAN");

  const nameCheck = validateClanName(name);
  if (!nameCheck.ok) {
    throw new Error(nameCheck.error === "FORBIDDEN_LINK" ? "CLAN_NAME_FORBIDDEN_LINK" : "INVALID_CLAN_NAME");
  }
  const tagCheck = validateClanTag(tag);
  if (!tagCheck.ok) {
    throw new Error(tagCheck.error === "FORBIDDEN_LINK" ? "CLAN_TAG_FORBIDDEN_LINK" : "INVALID_CLAN_TAG");
  }

  const cleanName = nameCheck.value;
  const cleanTag = tagCheck.value;

  const id = crypto.randomUUID();
  const nowSec = Math.floor(Date.now() / 1000);

  await db.batch([
    db
      .prepare(
        `INSERT INTO clans (id, name, tag, owner_id, total_mmr, member_count, created_at)
         VALUES (?, ?, ?, ?, ?, 1, ?)`
      )
      .bind(id, cleanName, cleanTag, userId, user.mmr, nowSec),
    db.prepare("UPDATE users SET clan_id = ?, version = version + 1 WHERE id = ?").bind(id, userId),
  ]);

  return {
    id,
    name: cleanName,
    tag: cleanTag,
    owner_id: userId,
    total_mmr: user.mmr,
    member_count: 1,
  };
}

export async function joinClan(db: D1Database, userId: string, clanId: string): Promise<ClanInfo> {
  const [user, clan] = await Promise.all([
    db.prepare("SELECT mmr, clan_id FROM users WHERE id = ?").bind(userId).first<{ mmr: number; clan_id: string | null }>(),
    db
      .prepare("SELECT id, name, tag, owner_id, total_mmr, member_count FROM clans WHERE id = ?")
      .bind(clanId)
      .first<ClanInfo>(),
  ]);
  if (!user) throw new Error("USER_NOT_FOUND");
  if (!clan) throw new Error("CLAN_NOT_FOUND");
  if (user.clan_id) throw new Error("ALREADY_IN_CLAN");
  if (clan.member_count >= 50) throw new Error("CLAN_FULL");

  await db.batch([
    db.prepare("UPDATE users SET clan_id = ?, version = version + 1 WHERE id = ?").bind(clan.id, userId),
    db
      .prepare("UPDATE clans SET member_count = member_count + 1, total_mmr = total_mmr + ? WHERE id = ?")
      .bind(user.mmr, clan.id),
  ]);

  return {
    ...clan,
    member_count: clan.member_count + 1,
    total_mmr: clan.total_mmr + user.mmr,
  };
}

export async function leaveClan(db: D1Database, userId: string): Promise<void> {
  const user = await db
    .prepare("SELECT mmr, clan_id FROM users WHERE id = ?")
    .bind(userId)
    .first<{ mmr: number; clan_id: string | null }>();
  if (!user?.clan_id) throw new Error("NOT_IN_CLAN");

  const clan = await db
    .prepare("SELECT id, member_count FROM clans WHERE id = ?")
    .bind(user.clan_id)
    .first<{ id: string; member_count: number }>();

  const stmts: D1PreparedStatement[] = [
    db.prepare("UPDATE users SET clan_id = NULL, version = version + 1 WHERE id = ?").bind(userId),
  ];

  if (clan) {
    if (clan.member_count <= 1) {
      stmts.push(db.prepare("DELETE FROM clans WHERE id = ?").bind(clan.id));
    } else {
      stmts.push(
        db
          .prepare("UPDATE clans SET member_count = member_count - 1, total_mmr = MAX(0, total_mmr - ?) WHERE id = ?")
          .bind(user.mmr, clan.id)
      );
    }
  }
  await db.batch(stmts);
}
