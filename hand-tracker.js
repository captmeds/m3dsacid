// Loaded only after the user presses Start camera. Pinned runtime and model, no frame uploads.
const VERSION='0.10.21';
const BASE=`https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}`;
export const MODEL='https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
export async function createHandTracker(){
  const {FilesetResolver,HandLandmarker}=await import(`${BASE}/vision_bundle.mjs`);
  const files=await FilesetResolver.forVisionTasks(`${BASE}/wasm`);
  return HandLandmarker.createFromOptions(files,{
    baseOptions:{modelAssetPath:MODEL,delegate:'CPU'},
    runningMode:'VIDEO',numHands:2,minHandDetectionConfidence:.65,
    minHandPresenceConfidence:.65,minTrackingConfidence:.65
  });
}
