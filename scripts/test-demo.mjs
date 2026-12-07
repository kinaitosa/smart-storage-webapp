import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { deleteApp, initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword } from "firebase/auth";
import {
  collection, connectFirestoreEmulator, doc, getDocFromServer, getDocsFromServer, getFirestore,
  runTransaction, serverTimestamp, setDoc, setLogLevel, terminate, updateDoc,
} from "firebase/firestore";
import { seedDemo } from "./seed-demo.mjs";

process.env.VITE_FIREBASE_EMULATORS = "true";
const { accounts } = await import("../accounts.js");
const password = randomUUID();
setLogLevel("silent");
await seedDemo({ password });
const clients = [];

async function connect(account) {
  const app = initializeApp({ projectId: "demo-smart-storage-webapp", apiKey: "demo-key" }, randomUUID());
  const db = getFirestore(app);
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
  const auth = getAuth(app);
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  clients.push({ app, db });
  const user = account && (await signInWithEmailAndPassword(auth, account.email, password)).user;
  return { db, uid: user?.uid };
}

const itemId = "workshop-item-001";
const homeSlot = "workshop-slot-001";
const wrongSlot = "workshop-slot-002";

function circulation({ db, uid }, type, slotId = null, requestId = randomUUID()) {
  const item = doc(db, "stores", "workshop", "items", itemId);
  const loan = doc(db, "stores", "workshop", "loans", itemId);
  const event = doc(db, "stores", "workshop", "events", requestId);
  const receipt = doc(db, "members", uid, "receipts", requestId);
  return runTransaction(db, async (transaction) => {
    if ((await transaction.get(receipt)).exists()) return;
    const current = await transaction.get(item);
    if (type === "checked_out") {
      if (current.get("status") !== "available") throw new Error("already in use");
      transaction.set(loan, { borrowerUid: uid });
      transaction.update(item, { status: "in_use", lastRequestId: requestId });
    }
    if (type === "returned") {
      transaction.delete(loan);
      transaction.update(item, { status: "available", lastRequestId: requestId });
    }
    transaction.set(event, { itemId, type, slotId, userId: uid, createdAt: serverTimestamp() });
    transaction.set(receipt, { storeId: "workshop", createdAt: serverTimestamp() });
  });
}

const denied = (promise) => assert.rejects(promise, { code: "permission-denied" });

try {
  const [guest, first, second, manager, otherManager] = await Promise.all([
    connect(), connect(accounts[3]), connect(accounts[4]), connect(accounts[0]), connect(accounts[1]),
  ]);
  const path = ["stores", "workshop", "items", itemId];
  const guests = await getDocsFromServer(collection(guest.db, "stores"));
  assert.equal(guests.size, 3);
  assert.equal((await getDocFromServer(doc(guest.db, ...path))).get("status"), "available");
  await denied(updateDoc(doc(guest.db, ...path), { name: "손전등" }));
  await denied(updateDoc(doc(second.db, ...path), { name: "손전등" }));
  await denied(updateDoc(doc(otherManager.db, ...path), { name: "손전등" }));
  await denied(updateDoc(doc(first.db, ...path), { status: "in_use", lastRequestId: randomUUID() }));
  await denied(updateDoc(doc(manager.db, ...path), { status: "in_use", lastRequestId: randomUUID() }));
  await denied(setDoc(doc(second.db, "members", second.uid), { role: "manager", storeId: "workshop" }));

  const props = { storeId: "workshop", name: "손전등", homeSlotId: homeSlot, photoKey: "drill",
    status: "available", lastRequestId: null };
  const newItem = ["stores", "workshop", "items", "workshop-test-item"];
  await setDoc(doc(manager.db, ...newItem), props);
  await updateDoc(doc(manager.db, ...newItem), { name: "LED 손전등" });

  const requests = [randomUUID(), randomUUID()];
  const contestants = [first, second];
  const results = await Promise.allSettled(contestants.map((client, index) =>
    circulation(client, "checked_out", null, requests[index])));
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  const winningIndex = results.findIndex((result) => result.status === "fulfilled");
  const borrower = contestants[winningIndex];
  const nonBorrower = contestants[1 - winningIndex];
  await circulation(borrower, "checked_out", null, requests[winningIndex]);
  assert.equal((await getDocFromServer(doc(guest.db, ...path))).get("status"), "in_use");
  const activeLoan = ["stores", "workshop", "loans", itemId];
  assert.equal((await getDocFromServer(doc(borrower.db, ...activeLoan))).get("borrowerUid"), borrower.uid);
  await denied(getDocFromServer(doc(nonBorrower.db, ...activeLoan)));
  await denied(updateDoc(doc(manager.db, ...path), { homeSlotId: wrongSlot }));
  await denied(circulation(nonBorrower, "returned", homeSlot));
  await denied(circulation(borrower, "returned", wrongSlot));
  await circulation(borrower, "wrong_slot", wrongSlot);
  assert.equal((await getDocFromServer(doc(guest.db, ...path))).get("status"), "in_use");

  const returnId = randomUUID();
  await circulation(borrower, "returned", homeSlot, returnId);
  await circulation(borrower, "returned", homeSlot, returnId);
  const item = await getDocFromServer(doc(guest.db, ...path));
  assert.equal(item.get("status"), "available");
  assert.equal(item.get("borrowerUid"), undefined);
  const history = (db) => getDocsFromServer(collection(db, "stores", "workshop", "events"));
  assert.deepEqual((await history(manager.db)).docs.map((event) => event.get("type")).sort(),
    ["checked_out", "returned", "wrong_slot"]);
  await denied(history(guest.db));
  await denied(history(borrower.db));
  await denied(history(otherManager.db));
  console.log("PASS: authenticated accounts, public listing, own-store edits, concurrent checkout, self-return, wrong-slot history and repeated requests");
} finally {
  await Promise.all(clients.map(async ({ app, db }) => {
    await terminate(db);
    await deleteApp(app);
  }));
}
