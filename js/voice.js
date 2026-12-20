// Voice notes: recorded with the microphone, kept in IndexedDB on this device only.
const DB = "utme-mastery-audio", STORE = "clips";
const open = () => new Promise((resolve, reject) => {
  const request = indexedDB.open(DB, 1);
  request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "id" });
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
const run = (mode, action) => open().then(db => new Promise((resolve, reject) => {
  const transaction = db.transaction(STORE, mode), request = action(transaction.objectStore(STORE));
  transaction.oncomplete = () => resolve(request.result);
  transaction.onerror = () => reject(transaction.error);
}));
export const saveClip = clip => run("readwrite", store => store.put(clip));
export const deleteClip = id => run("readwrite", store => store.delete(id));
export const allClips = () => run("readonly", store => store.getAll()).catch(() => []);
export const canRecord = () => Boolean(window.isSecureContext && navigator.mediaDevices?.getUserMedia && window.MediaRecorder && window.indexedDB);

export async function startRecording() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const wanted = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find(type => MediaRecorder.isTypeSupported(type));
  const recorder = new MediaRecorder(stream, wanted ? { mimeType: wanted } : undefined), chunks = [];
  recorder.ondataavailable = event => event.data.size && chunks.push(event.data);
  recorder.start(1000);
  return {
    stop: () => new Promise(resolve => {
      recorder.onstop = () => {
        stream.getTracks().forEach(track => track.stop());
        const mime = recorder.mimeType || wanted || "audio/webm";
        resolve({ blob: new Blob(chunks, { type: mime }), mime });
      };
      recorder.stop();
    })
  };
}
