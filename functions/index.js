const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const { initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const crypto = require("node:crypto");

initializeApp();
const db = getFirestore();

const ADMIN_PIN_SHA256 = defineSecret("ADMIN_PIN_SHA256");
const AHL_PIN_SHA256 = defineSecret("AHL_PIN_SHA256");
const EKRAM_PIN_SHA256 = defineSecret("EKRAM_PIN_SHA256");

function matchesPin(pin, expectedHex) {
  if (!/^\\d{6,12}$/.test(pin) || !/^[a-f0-9]{64}$/i.test(expectedHex)) return false;
  const actual = crypto.createHash("sha256").update(pin, "utf8").digest();
  const expected = Buffer.from(expectedHex, "hex");
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

exports.loginWithOrganizationPin = onCall({
  region: "europe-west1",
  enforceAppCheck: true,
  maxInstances: 3,
  secrets: [ADMIN_PIN_SHA256, AHL_PIN_SHA256, EKRAM_PIN_SHA256]
}, async (request) => {
  const pin = String(request.data?.pin || "");
  const orgId = String(request.data?.orgId || "");
  if (!/^\\d{6,12}$/.test(pin) || !["ahl", "ekram"].includes(orgId)) {
    throw new HttpsError("invalid-argument", "بيانات الدخول غير صحيحة.");
  }

  const adminMatch = matchesPin(pin, ADMIN_PIN_SHA256.value());
  const supervisorMatch = orgId === "ahl"
    ? matchesPin(pin, AHL_PIN_SHA256.value())
    : matchesPin(pin, EKRAM_PIN_SHA256.value());

  let uid, profile;
  if (adminMatch) {
    uid = "pin-admin";
    profile = { role: "admin", orgIds: ["ahl", "ekram"] };
  } else if (supervisorMatch) {
    uid = orgId === "ahl" ? "pin-supervisor-ahl" : "pin-supervisor-ekram";
    profile = { role: "supervisor", orgIds: [orgId] };
  } else {
    throw new HttpsError("unauthenticated", "الكود غير صحيح أو غير مصرح لهذه الجمعية.");
  }

  await db.doc("users/" + uid).set({
    ...profile,
    authMethod: "organization-pin",
    updatedAt: FieldValue.serverTimestamp()
  }, { merge: true });

  const customToken = await getAuth().createCustomToken(uid);
  return { token: customToken };
});
