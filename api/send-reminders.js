import webpush from 'web-push';
import admin from 'firebase-admin';

// VAPID-Daten aus den Vercel-Umgebungsvariablen laden
webpush.setVapidDetails(
  process.env.VAPID_SUBJECT || 'mailto:deine-email@beispiel.de',
  process.env.VAPID_PUBLIC_KEY,
  process.env.VAPID_PRIVATE_KEY
);

// Firebase Admin nur einmal initialisieren
if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert({
      projectId: process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
    }),
  });
}

const db = admin.firestore();

// Wandelt einen Date-Wert in "YYYY-MM-DDTHH:mm" in deiner Zeitzone um
function formatLocalMinute(date, timeZone = 'Europe/Berlin') {
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const get = (type) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}:${get('second')}`;
}

export default async function handler(req, res) {
  // Schutz, damit nicht jeder den Endpunkt aufrufen kann
  if (process.env.CRON_SECRET && req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) {
    return res.status(401).json({ error: 'Nicht autorisiert' });
  }

  try {
    const timeZone = process.env.REMINDER_TIMEZONE || 'Europe/Berlin';
    const lookbackMinutes = Number(process.env.REMINDER_LOOKBACK_MINUTES || 15);

    const nowMinute = formatLocalMinute(new Date(), timeZone);
    const cutoffMinute = formatLocalMinute(new Date(Date.now() - lookbackMinutes * 60_000), timeZone);

    let sent = 0;

    // 1. Alle Nutzer aus Firestore laden
    const usersSnap = await db.collection('users').get();

    for (const userDoc of usersSnap.docs) {
      const uid = userDoc.id;

      // 2. Push-Subscriptions des Nutzers laden (Pfad ggf. an deine DB anpassen)
      const subsSnap = await db.collection('users').doc(uid).collection('pushSubscriptions').get();
      if (subsSnap.empty) continue;

      // 3. Einträge des Nutzers laden
      const eintraegeSnap = await db.collection('users').doc(uid).collection('eintraege').get();

      for (const docSnap of eintraegeSnap.docs) {
        const e = docSnap.data();

        // Nur offene Einträge mit Erinnerungszeitpunkt, die noch nicht gesendet wurden
        if (!e.erinnerungAm || e.erledigt || e.erinnerungGesendet) continue;

        // Prüfen, ob erinnerungAm im aktuellen Zeitfenster liegt (z. B. letzte 15 Min. bis jetzt)
        console.log({
  erinnerungAm,
  erinnerungGesendet,
  nowMinute,
  cutoffMinute,
});     
        const due = e.erinnerungAm > cutoffMinute && e.erinnerungAm <= nowMinute;
        if (!due) continue;

        const details = [e.text, e.seite && `S. ${e.seite}`, e.aufgabe && `Aufg. ${e.aufgabe}`]
          .filter(Boolean)
          .join(' · ');

        const payload = JSON.stringify({
          title: `Erinnerung: ${e.fach}`,
          body: details || `Eintrag (${e.art || 'Aufgabe'}) ist fällig.`,
          url: '/hausaufgabenheft.html',
        });

        let delivered = false;

        // 4. Push an alle gespeicherten Geräte des Nutzers schicken
        await Promise.all(
          subsSnap.docs.map(async (subDoc) => {
            const sub = subDoc.data();
            try {
              await webpush.sendNotification(sub, payload);
              delivered = true;
            } catch (err) {
              console.error('Fehler beim Senden an ein Gerät:', err.statusCode);
              if (err.statusCode === 404 || err.statusCode === 410) {
                await subDoc.ref.delete();
              }
            }
          })
        );

        // 5. Flag setzen, damit derselbe Eintrag nicht doppelt rausgeht
        if (delivered) {
          await docSnap.ref.update({
            erinnerungGesendet: true,
            erinnerungGesendetAm: new Date().toISOString(),
          });
          sent++;
        }
      }
    }

    if (sent === 0) {
      return res.status(200).json({ message: 'Nichts zu senden.', nowMinute, cutoffMinute });
    }

    return res.status(200).json({ ok: true, sent, nowMinute, cutoffMinute });
  } catch (error) {
    console.error('Fehler in send-reminders:', error);
    return res.status(500).json({ error: 'Interner Serverfehler' });
  }
}
