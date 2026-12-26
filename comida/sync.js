// Modo en línea de Comanda: comparte pedidos y menú entre celulares con Firebase Firestore.
// Firestore guarda una copia en el teléfono: si se va la señal, sigue funcionando y sube todo al regresar.
// Datos: puestos/{codigo} (menú) y puestos/{codigo}/pedidos/{id}.
import { initializeApp } from "./vendor/firebase-app.js";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  doc, setDoc, collection, query, where, onSnapshot, connectFirestoreEmulator
} from "./vendor/firebase-firestore.js";

export async function iniciar(config, codigo, { alRecibir, alMenu, alEstado }) {
  const app = initializeApp(config, "comanda-" + codigo);
  const db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
  if (config.emulador) connectFirestoreEmulator(db, "127.0.0.1", config.emulador); // solo para pruebas
  const base = doc(db, "puestos", codigo);
  const pedidos = collection(base, "pedidos");

  // Solo se escuchan los pedidos de los últimos 3 días, para que sea ligero.
  const desde = new Date(Date.now() - 3 * 864e5);
  const desdeISO = desde.getFullYear() + "-" + String(desde.getMonth() + 1).padStart(2, "0") + "-" + String(desde.getDate()).padStart(2, "0");

  const estado = () => alEstado(navigator.onLine ? "enlinea" : "sinred");
  window.addEventListener("online", estado);
  window.addEventListener("offline", estado);

  const quitar1 = onSnapshot(query(pedidos, where("fecha", ">=", desdeISO)), { includeMetadataChanges: true }, (snap) => {
    alRecibir(snap.docs.map((d) => d.data()));
    alEstado(snap.metadata.fromCache && !navigator.onLine ? "sinred" : "enlinea");
  }, (err) => { console.error(err); alEstado("error"); });
  const quitar2 = onSnapshot(base, (snap) => { const d = snap.data(); if (d && d.menu) alMenu(d.menu); }, () => {});

  return {
    guardarPedido(p) { setDoc(doc(pedidos, p.id), JSON.parse(JSON.stringify(p))).catch((e) => { console.error(e); alEstado("error"); }); },
    guardarMenu(menu) { setDoc(base, { menu: JSON.parse(JSON.stringify(menu)) }, { merge: true }).catch(() => {}); },
    detener() { quitar1(); quitar2(); window.removeEventListener("online", estado); window.removeEventListener("offline", estado); }
  };
}
