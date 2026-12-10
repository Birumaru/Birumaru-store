// Dimuat SETELAH script.js. Menimpa handler lokal dengan versi Supabase.
(function () {
  // Toast tampil lebih lama untuk pesan panjang
  window.toast = function (m) {
    var t = $("toast"); t.textContent = m; t.classList.add("show");
    clearTimeout(window._tt); window._tt = setTimeout(function () { t.classList.remove("show"); }, Math.max(2400, String(m).length * 80));
  };
  if (!window.supabase || !window.SUPABASE_URL || SUPABASE_URL.indexOf("YOUR-") > -1) {
    console.warn("Supabase belum dikonfigurasi: isi config.js");
    return;
  }
  var base = String(SUPABASE_URL).trim();
  try { base = new URL(base).origin; } catch (e) {} // buang garis miring di akhir dan path tambahan
  var cfgErr = "";
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.(co|in|net)$/i.test(base))
    cfgErr = "URL di config.js salah (terbaca: " + base + "). Harus berbentuk https://xxxx.supabase.co";
  else if (!/^(sb_publishable_|eyJ)/.test(String(SUPABASE_ANON_KEY).trim()))
    cfgErr = "Key di config.js salah. Pakai Publishable key (sb_publishable_...) atau anon key.";
  if (cfgErr) console.error(cfgErr);
  var sb = window.supabase.createClient(base, String(SUPABASE_ANON_KEY).trim()), user = null, ch = null;

  // ---------- Sesi ----------
  function sync(session) {
    user = session ? session.user : null;
    if (user) lsSet(SESS_K, { email: user.email, name: (user.user_metadata && user.user_metadata.name) || user.email });
    else { try { localStorage.removeItem(SESS_K); } catch (e) {} }
    applyUser();
    setTimeout(checkAdmin, 0); // jangan panggil Supabase langsung di dalam callback auth
  }
  sb.auth.getSession().then(function (r) { sync(r.data.session); });
  sb.auth.onAuthStateChange(function (_e, s) { sync(s); });

  // ---------- Login / daftar ----------
  $("lsubmit").onclick = async function () {
    var err = $("lerr"), email = $("lemail").value.trim().toLowerCase(), pw = $("lpass").value, name = $("lname").value.trim();
    err.textContent = "";
    if (cfgErr) return err.textContent = cfgErr;
    if (!/^\S+@\S+\.\S+$/.test(email)) return err.textContent = "Format email tidak valid.";
    if (pw.length < 8) return err.textContent = "Kata sandi minimal 8 karakter.";
    if (reg) {
      if (name.length < 2) return err.textContent = "Isi nama kamu.";
      var r = await sb.auth.signUp({ email: email, password: pw, options: { data: { name: name } } });
      if (r.error) return err.textContent = r.error.message;
      if (!r.data.session) { toast("Cek email untuk konfirmasi akun, lalu masuk."); setMode(false); return; }
    } else {
      var r2 = await sb.auth.signInWithPassword({ email: email, password: pw });
      if (r2.error) return err.textContent = "Email atau kata sandi salah.";
    }
    $("lpass").value = ""; toast("Berhasil masuk"); location.hash = "topup";
  };
  $("loginbtn").onclick = function (e) {
    if (user) { e.preventDefault(); sb.auth.signOut().then(function () { toast("Kamu sudah keluar"); }); }
  };

  // ---------- Pesanan ----------
  function genId() {
    return "BMS-" + Date.now().toString(36).toUpperCase().slice(-5) + Math.random().toString(36).slice(2, 5).toUpperCase();
  }
  async function send(o, text) {
    if (cfgErr) return toast(cfgErr);
    if (!user) { toast("Masuk dulu untuk memesan"); location.hash = "login"; return; }
    var w = window.open("about:blank", "_blank"); // dibuka sinkron agar tidak diblokir popup blocker
    o.id = genId();
    var r = await sb.from("orders").insert(o);
    if (r.error) { if (w) w.close(); console.error(r.error); return toast("Gagal menyimpan pesanan: " + String(r.error.message || r.error.code).slice(0, 110)); }
    $("sid").value = o.id; toast("Pesanan dibuat: " + o.id);
    var url = "https://wa.me/" + WA + "?text=" + encodeURIComponent(text + "\n\u2022 No. Pesanan: " + o.id);
    if (w) w.location.href = url; else window.location.href = url;
  }
  $("orderTopup").onclick = function () {
    var id = $("rid").value.trim(), snd = $("tsender").value.trim();
    if (sel === null) return toast("Pilih nominal VP dulu");
    if (!snd) return toast("Isi nama pengirim pembayaran");
    if (!$("tpaid").checked) return toast("Konfirmasi pembayaran dulu");
    if (!/^.+#.+$/.test(id)) return toast("Isi Riot ID dengan format Nama#TAG");
    var p = PKGS[sel], pay = TP[tIdx].n;
    send({ type: "topup", detail: "Topup " + p[0], riot_id: id, amount: p[1], payment_method: pay, sender_name: snd },
      "Halo Birumaru Store, saya mau topup:\n\u2022 Paket: " + p[0] + "\n\u2022 Harga: " + rp(p[1]) +
      "\n\u2022 Riot ID: " + id + "\n\u2022 Pembayaran: " + pay + " | Pengirim: " + snd);
  };
  $("orderJoki2").onclick = function () {
    var s = jokiTotal(), id = $("jid").value.trim(), snd = $("jsender").value.trim();
    if (!s) return toast("Pilih target rank yang lebih tinggi");
    if (!/^.+#.+$/.test(id)) return toast("Isi Riot ID dengan format Nama#TAG");
    if (!$("jagree").checked) return toast("Centang persetujuan risiko dulu");
    if (!snd) return toast("Isi nama pengirim pembayaran");
    if (!$("jpaid").checked) return toast("Konfirmasi pembayaran dulu");
    var pay = PAY[payIdx].n, note = $("jnote").value.trim(), lab = $("jlabel").textContent;
    send({ type: "joki", detail: "Joki " + lab, riot_id: id, amount: s, payment_method: pay, sender_name: snd, note: note || null },
      "Halo Birumaru Store, saya mau order joki:\n\u2022 Rank: " + lab + "\n\u2022 Harga: " + rp(s) +
      "\n\u2022 Riot ID: " + id + "\n\u2022 Pembayaran: " + pay + " | Pengirim: " + snd + "\n\u2022 Catatan: " + (note || "-"));
  };

  // ---------- Cek status ----------
  $("chk").onclick = async function () {
    var id = $("sid").value.trim().toUpperCase(), box = $("sres"), own = null, st = null, upd = null;
    box.textContent = "";
    if (!id) return toast("Masukkan nomor pesanan");
    if (user) { var q = await sb.from("orders").select("*").eq("id", id).maybeSingle(); own = q.data; }
    if (own) { st = own.status; upd = own.updated_at; }
    else {
      var r = await sb.rpc("get_order_status", { p_id: id });
      if (r.data && r.data.length) { st = r.data[0].status; upd = r.data[0].updated_at; }
    }
    var d = document.createElement("div"); d.className = "ores";
    if (st) {
      var h = document.createElement("b"); h.textContent = id;
      var bd = document.createElement("span"); bd.className = "badge"; bd.textContent = st;
      var pre = document.createElement("pre");
      pre.textContent = (own ? own.detail + "\n\u2022 Total: " + rp(own.amount) + "\n\u2022 Dibuat: " + new Date(own.created_at).toLocaleString("id-ID") + "\n" : "") +
        "\u2022 Diperbarui: " + new Date(upd).toLocaleString("id-ID");
      d.append(h, " ", bd, pre);
    } else d.textContent = "Pesanan " + id + " tidak ditemukan.";
    var a = document.createElement("a"); a.className = "btn"; a.style.marginTop = "12px"; a.target = "_blank";
    a.href = "https://wa.me/" + WA + "?text=" + encodeURIComponent("Halo Birumaru Store, saya mau cek status pesanan " + id);
    a.textContent = "Tanyakan ke Admin"; d.append(a); box.append(d);
  };

  // ---------- Panel admin ----------
  async function checkAdmin() {
    var on = false;
    if (user) {
      var r = await sb.from("profiles").select("role").eq("id", user.id).maybeSingle();
      on = !!(r.data && r.data.role === "admin");
    }
    $("admin").hidden = !on; $("navadm").hidden = !on;
    if (ch) { sb.removeChannel(ch); ch = null; }
    if (!on) return;
    $("aid").closest(".row").hidden = true; $("aadd").hidden = true;
    $("admin").querySelector(".sub").textContent = "Pesanan masuk otomatis. Ubah status, pelanggan melihatnya di Cek Pesanan.";
    loadAdmin();
    ch = sb.channel("orders-rt").on("postgres_changes", { event: "*", schema: "public", table: "orders" }, loadAdmin).subscribe();
  }
  async function loadAdmin() {
    var box = $("alist"), r = await sb.from("orders").select("*").order("created_at", { ascending: false }).limit(100);
    if (r.error) { box.textContent = "Tidak bisa memuat data."; return; }
    box.textContent = "";
    if (!r.data.length) box.textContent = "Belum ada pesanan.";
    r.data.forEach(function (o) {
      var row = document.createElement("div"); row.className = "ores"; row.style.marginBottom = "10px";
      var h = document.createElement("b"); h.textContent = o.id + " \u2022 " + rp(o.amount);
      var p = document.createElement("pre");
      p.textContent = o.detail + "\nRiot ID: " + o.riot_id + "\nBayar: " + o.payment_method + " | Pengirim: " + o.sender_name +
        (o.note ? "\nCatatan: " + o.note : "") + "\n" + new Date(o.created_at).toLocaleString("id-ID");
      var s = document.createElement("select");
      STATUS.forEach(function (x) { s.add(new Option(x)); }); s.value = o.status;
      s.onchange = function () {
        sb.from("orders").update({ status: s.value }).eq("id", o.id)
          .then(function (res) { toast(res.error ? "Gagal memperbarui" : "Status diperbarui"); });
      };
      var x = document.createElement("button"); x.className = "tbtn"; x.textContent = "Hapus"; x.style.marginTop = "8px";
      x.onclick = function () {
        if (!x.dataset.c) { x.dataset.c = 1; x.textContent = "Yakin hapus?"; return; }
        sb.from("orders").delete().eq("id", o.id).then(function (res) { if (res.error) toast("Gagal menghapus"); else loadAdmin(); });
      };
      row.append(h, p, s, x); box.append(row);
    });
  }
})();
