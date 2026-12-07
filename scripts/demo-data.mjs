const stores = [
  {
    id: "workshop", name: "공유 공방 A", category: "공구와 작업 장비", position: "0% 0%",
    slotLabels: ["A-01", "A-02"],
    items: [["전동드릴", "drill", 0], ["망치", "hammer", 1], ["몽키 스패너", "wrench", 0], ["줄자", "tape", 1]],
  },
  {
    id: "garage", name: "레고 카페 B", category: "레고 블록과 조립 세트", position: "0% 100%",
    slotLabels: ["B-01", "B-02"],
    items: [["전동 드라이버", "drill", 0], ["정비 망치", "hammer", 1], ["조절 렌치", "wrench", 0], ["줄자", "tape", 1]],
  },
  {
    id: "school-lab", name: "보드게임 카페 C", category: "보드게임과 게임 구성품", position: "100% 0%",
    slotLabels: ["C-01", "C-02"],
    items: [["실습용 전동드릴", "drill", 0], ["플라스틱 망치", "hammer", 1], ["몽키 스패너", "wrench", 0], ["줄자", "tape", 1]],
  },
];

export function demoDocuments(db) {
  return stores.flatMap(({ id, slotLabels, items, ...data }) => {
    const store = db.collection("stores").doc(id);
    const slots = slotLabels.map((label, index) => ({
      ref: store.collection("slots").doc(id + "-slot-00" + (index + 1)),
      data: { label },
    }));
    const itemDocuments = items.map(([name, photoKey, slotIndex], index) => ({
      ref: store.collection("items").doc(id + "-item-00" + (index + 1)),
      data: { storeId: id, name, photoKey, homeSlotId: slots[slotIndex].ref.id, status: "available", lastRequestId: null },
    }));
    return [{ ref: store, data }, ...slots, ...itemDocuments];
  });
}
