import { pathToFileURL } from "node:url";
import { readFile } from "node:fs/promises";
import { deleteApp, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { demoDocuments } from "./demo-data.mjs";

const demoProjectId = "demo-smart-storage-webapp";
const cloudProjectId = "smart-storage-webapp";

export async function seedDemo({ local = true, password, memberIds } = {}) {
  const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  const dbHost = process.env.FIRESTORE_EMULATOR_HOST;
  if (local && (!/^(localhost|127\.0\.0\.1):[0-9]+$/.test(authHost ?? "") ||
      !/^(localhost|127\.0\.0\.1):[0-9]+$/.test(dbHost ?? "") || !password)) {
    throw new Error("Run with both local emulators and set DEMO_ACCOUNT_PASSWORD.");
  }
  if (!local && (authHost || dbHost || process.env.GOOGLE_APPLICATION_CREDENTIALS)) {
    throw new Error("Use Application Default Credentials from Google sign-in for cloud seeding.");
  }
  process.env.VITE_FIREBASE_EMULATORS = local ? "true" : "false";
  const { accounts } = await import("../accounts.js");
  if (!local && accounts.some(({ email }) => !email)) throw new Error("Configure the demo email map before cloud seeding.");
  if (!local && (!memberIds || accounts.some(({ alias }) => typeof memberIds[alias] !== "string") ||
      new Set(accounts.map(({ alias }) => memberIds[alias])).size !== accounts.length)) {
    throw new Error("Provide five distinct UIDs from Firebase Authentication.");
  }
  const app = initializeApp({ projectId: local ? demoProjectId : cloudProjectId });
  try {
    const auth = getAuth(app);
    const db = getFirestore(app);
    const members = await Promise.all(accounts.map(async ({ alias, email, role, storeId }) => {
      let user;
      if (local) {
        try {
          user = await auth.getUserByEmail(email);
        } catch (error) {
          if (error.code !== "auth/user-not-found") throw error;
          user = await auth.createUser({ email, password });
        }
      } else {
        user = await auth.getUser(memberIds[alias]);
        if (user.disabled || user.email !== email) {
          throw new Error("The UID does not match the enabled Authentication account: " + alias);
        }
      }
      return { ref: db.collection("members").doc(user.uid), data: storeId ? { role, storeId } : { role } };
    }));
    const documents = [...demoDocuments(db), ...members];
    const snapshots = await db.getAll(...documents.map(({ ref }) => ref));
    const batch = db.batch();
    let created = 0;
    for (const [index, snapshot] of snapshots.entries()) {
      const { ref, data } = documents[index];
      if (snapshot.exists) {
        if (ref.parent.id === "members" &&
            (snapshot.get("role") !== data.role || snapshot.get("storeId") !== data.storeId)) {
          throw new Error("Existing member has a different role: " + ref.id);
        }
        continue;
      }
      batch.create(ref, data);
      created++;
    }
    if (created) await batch.commit();
    return created;
  } finally {
    await deleteApp(app);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const local = args.length === 0;
  if (!local && (args.length !== 3 || args[0] !== "--cloud" || args[1] !== cloudProjectId)) {
    throw new Error("Usage: node scripts/seed-demo.mjs [--cloud smart-storage-webapp <UID-file.json>]");
  }
  const memberIds = local ? undefined : JSON.parse(await readFile(args[2], "utf8"));
  const count = await seedDemo({ local, memberIds, password: process.env.DEMO_ACCOUNT_PASSWORD });
  console.log(count + " Firestore documents created.");
}
