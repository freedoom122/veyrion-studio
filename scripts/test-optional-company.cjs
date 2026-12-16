const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { z } = require("zod");
const { isOptionalCallbackNumber } = require("../server/utils/serviceRequest");

const extract = (file, schema) => {
  const source = fs.readFileSync(path.resolve(__dirname, "..", file), "utf8");
  const code = source.match(new RegExp("const " + schema + " = z\\.object\\(\\{[\\s\\S]*?\\n\\}\\);"))[0];
  return vm.runInNewContext(code + "\n" + schema, { z, isOptionalCallbackNumber });
};
const auth = extract("server/routes/api/auth.js", "registerSchema");
const contact = extract("server/routes/api/index.js", "contactSchema");
const booking = extract("server/routes/api/index.js", "bookingSchema");
const profile = { name:"QA Customer", email:"customer@example.test" };
const enquiry = { ...profile, type:"Frontend", brief:"Synthetic request for validation only. Never sent to a live account." };
for (const [schema, payload, max] of [
  [auth, { ...profile, password:"Test-Only-For-Schema-1684" }, 120],
  [contact, enquiry, 200],
  [booking, { ...enquiry, preferredDate:"2027-01-15", preferredTime:"12:00", timezone:"Europe/Bucharest" }, 120]
]) {
  for (const company of [undefined, "", "   "]) {
    assert.equal(schema.parse({ ...payload, company }).company, "");
  }
  assert.equal(schema.parse({ ...payload, company:"  Example Studio  " }).company, "Example Studio");
  assert.equal(schema.safeParse({ ...payload, company:"X" }).success, false);
  assert.equal(schema.safeParse({ ...payload, company:"X".repeat(max+1) }).success, false);
  if (schema === auth) assert.equal(schema.safeParse({ ...payload, email:"no-address" }).success, false);
  else assert.equal(schema.parse({ ...payload, email:"no-address" }).email, undefined);
}
console.log("PASS: optional company on registration, enquiries and bookings; bounds retained and personal email accepted.");
