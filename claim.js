/* DEME Christmas Quiz – code allocation (shared by the site and the tests). Same mechanism as the Decathlon quiz. */
(function (root) {
  var P = "deme2212";          // Firebase Realtime Database path
  var SALT = "deme2212:";
  var TOTAL_TICKETS = 100;     // what we communicate
  var POOL = 50;               // codes in the quiz (all of them)
  var PER_CODE = 2;

  function normEmail(e) { return String(e || "").trim().toLowerCase(); }
  function validEmail(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 120; }

  async function sha256hex(s) {
    var c = (root.crypto && root.crypto.subtle) ? root.crypto.subtle : require("crypto").webcrypto.subtle;
    var buf = await c.digest("SHA-256", new TextEncoder().encode(s));
    return Array.from(new Uint8Array(buf)).map(function (b) { return b.toString(16).padStart(2, "0"); }).join("");
  }
  function pad(i) { return (i < 10 ? "0" : "") + i; }
  function ticketsLeft(takenCount) { return Math.max(0, (POOL - takenCount) * PER_CODE); }

  async function readCode(db, i) {
    var s = await db.ref(P + "/codes/" + i).once("value");
    return s.val();
  }
  // existing winner (other device): register yourself as a reader of your own code
  async function readOwn(db, uid, i, h) {
    await db.ref(P + "/readers/" + i + "/" + uid).set(h);
    return readCode(db, i);
  }

  // Returns {status:"new"|"existing"|"soldout", code, index}
  async function claim(db, name, email, opts) {
    opts = opts || {};
    var ts = opts.serverTimestamp, uid = opts.uid;
    if (!uid) throw new Error("auth");
    email = normEmail(email); name = String(name || "").trim().slice(0, 80);
    if (name.length < 2) throw new Error("name");
    if (!validEmail(email)) throw new Error("email");
    var h = await sha256hex(SALT + email);
    for (var attempt = 0; attempt < 12; attempt++) {
      var ex = (await db.ref(P + "/claims/" + h).once("value")).val();
      if (ex && ex.i) return { status: "existing", code: await readOwn(db, uid, ex.i, h), index: ex.i };
      var taken = (await db.ref(P + "/taken").once("value")).val() || {};
      var free = [];
      for (var k = 0; k < POOL; k++) if (!taken[pad(k)]) free.push(pad(k));
      if (!free.length) return { status: "soldout" };
      // random free index: fewer collisions when players claim at the same time
      var i = free[Math.floor(Math.random() * Math.min(free.length, 8 + attempt * 4))];
      var u = {};
      u["taken/" + i] = true;
      u["byIndex/" + i] = h;
      u["claims/" + h] = { i: i, t: ts };
      u["log/" + i] = { name: name, email: email, t: ts };
      u["readers/" + i + "/" + uid] = h;
      try {
        await db.ref(P).update(u);
        return { status: "new", code: await readCode(db, i), index: i };
      } catch (e) {
        await new Promise(function (r) { setTimeout(r, 150 + Math.random() * 400); });
      }
    }
    throw new Error("busy");
  }

  var api = { claim: claim, ticketsLeft: ticketsLeft, sha256hex: sha256hex, normEmail: normEmail,
              validEmail: validEmail, POOL: POOL, PER_CODE: PER_CODE, TOTAL_TICKETS: TOTAL_TICKETS, SALT: SALT, PATH: P };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.DemeTix = api;
})(typeof window !== "undefined" ? window : globalThis);
