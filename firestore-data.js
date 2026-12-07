import {
  collection, doc, getDocFromServer, getDocsFromServer, limit, onSnapshot,
  orderBy, query, runTransaction, serverTimestamp,
} from "firebase/firestore";
import { auth, db } from "./firebase-client.js";

const storeCollection = (storeId, name) => collection(db, "stores", storeId, name);
const itemRef = (storeId, itemId) => doc(storeCollection(storeId, "items"), itemId);
const withId = (snapshot) => ({ ...snapshot.data(), id: snapshot.id });

export async function getStores() {
  const snapshot = await getDocsFromServer(collection(db, "stores"));
  return snapshot.docs.map(withId).sort((a, b) => a.name.localeCompare(b.name, "ko"));
}

export async function getStore(storeId) {
  const snapshot = await getDocFromServer(doc(db, "stores", storeId));
  return snapshot.exists() ? withId(snapshot) : null;
}

export async function getMember(uid) {
  const snapshot = await getDocFromServer(doc(db, "members", uid));
  return snapshot.exists() ? snapshot.data() : null;
}

export async function getSlots(storeId) {
  const snapshot = await getDocsFromServer(query(storeCollection(storeId, "slots"), orderBy("label")));
  return snapshot.docs.map(withId);
}

export function watchItems(storeId, update, onError) {
  return onSnapshot(storeCollection(storeId, "items"), { includeMetadataChanges: true }, (snapshot) => {
    const items = snapshot.docs.map(withId).sort((a, b) => a.id.localeCompare(b.id));
    update(items, snapshot.metadata.fromCache);
  }, onError);
}

export function watchHistory(storeId, update, onError) {
  const recent = query(storeCollection(storeId, "events"), orderBy("createdAt", "desc"), limit(30));
  return onSnapshot(recent, (snapshot) => update(snapshot.docs.map(withId)), onError);
}

export async function saveItem(storeId, itemId, fields) {
  const ref = itemId ? itemRef(storeId, itemId) :
    itemRef(storeId, storeId + "-item-" + crypto.randomUUID());
  return runTransaction(db, async (transaction) => {
    const current = await transaction.get(ref);
    if (itemId) {
      if (!current.exists()) throw new Error("수정할 물품을 찾을 수 없습니다.");
      if (current.data().status === "in_use" && fields.homeSlotId !== current.data().homeSlotId) {
        throw new Error("사용 중에는 지정 반납 위치를 바꿀 수 없습니다.");
      }
      transaction.update(ref, fields);
    } else {
      if (current.exists()) throw new Error("물품 번호가 이미 있습니다. 다시 등록해 주세요.");
      transaction.set(ref, { ...fields, status: "available", lastRequestId: null, storeId });
    }
    return ref.id;
  });
}

export async function confirmBorrower(storeId, itemId, uid) {
  const denied = "대여한 계정으로 로그인해야 반납할 수 있습니다.";
  try {
    const loan = await getDocFromServer(doc(storeCollection(storeId, "loans"), itemId));
    if (!loan.exists() || loan.data().borrowerUid !== uid) throw new Error(denied);
  } catch (error) {
    if (error.code === "permission-denied") throw new Error(denied);
    throw error;
  }
}

export async function recordCirculation(storeId, itemId, uid, type, slotId, requestId) {
  if (auth.currentUser?.uid !== uid) throw new Error("로그인 상태를 다시 확인해 주세요.");
  const item = itemRef(storeId, itemId);
  const event = doc(storeCollection(storeId, "events"), requestId);
  const loan = doc(storeCollection(storeId, "loans"), itemId);
  const receipt = doc(db, "members", uid, "receipts", requestId);

  await runTransaction(db, async (transaction) => {
    if ((await transaction.get(receipt)).exists()) return;
    const current = await transaction.get(item);
    const before = current.data();
    const checkout = type === "checked_out";
    if (!before || before.status !== (checkout ? "available" : "in_use")) {
      throw new Error("물품 상태가 바뀌었습니다. 현재 상태를 확인해 주세요.");
    }
    if (type === "returned" && before.homeSlotId !== slotId) {
      throw new Error("지정 반납 위치의 QR을 다시 스캔해 주세요.");
    }
    if (checkout) {
      transaction.set(loan, { borrowerUid: uid });
      transaction.update(item, { status: "in_use", lastRequestId: requestId });
    } else if (type === "returned") {
      transaction.delete(loan);
      transaction.update(item, { status: "available", lastRequestId: requestId });
    }
    transaction.set(event, { itemId, type, slotId, userId: uid, createdAt: serverTimestamp() });
    transaction.set(receipt, { storeId, createdAt: serverTimestamp() });
  });
}
