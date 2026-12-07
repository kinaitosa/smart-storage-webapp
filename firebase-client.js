import { initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore } from "firebase/firestore";

const nodeEnv = typeof process === "undefined" ? {} : process.env;
const local = (import.meta.env?.VITE_FIREBASE_EMULATORS ?? nodeEnv.VITE_FIREBASE_EMULATORS) === "true";
const rawConfig = import.meta.env?.VITE_FIREBASE_WEB_CONFIG ?? nodeEnv.VITE_FIREBASE_WEB_CONFIG;

function parseWebConfig(text) {
  if (!text) return null;
  try {
    const config = JSON.parse(text);
    return config?.projectId && config?.apiKey && config?.appId ? config : null;
  } catch {
    return null;
  }
}

const config = local ? {
  projectId: "demo-smart-storage-webapp",
  apiKey: "demo-key",
} : parseWebConfig(rawConfig);
export const app = config ? initializeApp(config) : null;
export const auth = app ? getAuth(app) : null;
export const db = app ? getFirestore(app) : null;

if (local) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099");
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
}
