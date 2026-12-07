const nodeEnv = typeof process === "undefined" ? {} : process.env;
const emulatorMode = (import.meta.env?.VITE_FIREBASE_EMULATORS ?? nodeEnv.VITE_FIREBASE_EMULATORS) === "true";
const rawAliases = import.meta.env?.VITE_FIREBASE_ACCOUNT_EMAILS ?? nodeEnv.VITE_FIREBASE_ACCOUNT_EMAILS;

function readAliases() {
  try {
    return rawAliases ? (JSON.parse(rawAliases) ?? {}) : {};
  } catch {
    return {};
  }
}

const emails = readAliases();
const definitions = [
  { alias: "공방관리자", localEmail: "demo-admin-a@example.test", role: "manager", storeId: "workshop" },
  { alias: "레고관리자", localEmail: "demo-admin-b@example.test", role: "manager", storeId: "garage" },
  { alias: "보드게임관리자", localEmail: "demo-admin-c@example.test", role: "manager", storeId: "school-lab" },
  { alias: "이용자하나", localEmail: "demo-user-a@example.test", role: "member" },
  { alias: "이용자둘", localEmail: "demo-user-b@example.test", role: "member" },
];

export const accounts = definitions.map(({ localEmail, ...account }) => ({
  ...account, email: emulatorMode ? localEmail : emails[account.alias] || null,
}));

export function accountForAlias(alias) {
  return accounts.find((account) => account.alias === alias.trim().normalize("NFC"));
}
