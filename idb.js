
export function openDB(name, version, upgrade){
  return new Promise((resolve, reject)=>{
    const req = indexedDB.open(name, version);
    req.onerror = ()=>reject(req.error);
    req.onupgradeneeded = ()=>upgrade && upgrade(req.result, req.transaction);
    req.onsuccess = ()=>resolve(req.result);
  });
}
export function tx(db, store, mode='readonly'){
  const t = db.transaction(store, mode);
  return [t, t.objectStore(store)];
}
