/**
 * Moduł aparatu: publiczne API dla GUI.
 *
 * Start aplikacji (główny komponent):
 *   configureCamera({ getBaseUrl, getUsername });
 *   const recovered = await recoverPendingCapture();   // zdjęcie sprzed ubicia aplikacji
 *   const stopQueue = await startUploadQueue();         // kolejka /api/images
 *
 * Skan AI (wizjer w aplikacji, bez przełączania na systemowy aparat):
 *   const status = await getIdentificationStatus();     // enabled? max_image_mb?
 *   if (isInAppCameraSupported() && (await ensureCameraPermission()) === 'granted')
 *     <CameraCaptureModal onResult={(shot) => shot.kind === 'ok' && identify(shot.photo, 'pcb')} />
 *   // na webie: const shot = await takePhoto({ context: { purpose: 'identify', scanType: 'pcb' } });
 *
 * Zdjęcia do formularza:
 *   const shot = await takePhoto({ bucket: 'pending_uploads', context: { purpose: 'draft', draftId } });
 *   if (shot.kind === 'ok') await enqueueDraftPhoto(draftId, shot.photo);
 *   // ...po utworzeniu rekordu:
 *   await attachToItem(draftId, 'component', newId);
 */
export { configureCamera } from './config';
export { getCameraPermission, ensureCameraPermission, openAppSettings } from './permissions';
export {
  takePhoto,
  pickFromGallery,
  pickManyFromGallery,
  recoverPendingCapture,
  captureFromCameraView,
  isInAppCameraSupported,
} from './capture';
export type { CaptureOptions, CameraShutter } from './capture';
export { CameraCaptureModal } from './CameraCaptureModal';
export { deletePhoto, cleanupOrphans } from './photoStore';
export { getIdentificationStatus, identify, uploadImage } from './upload';
export {
  getQueue,
  subscribeQueue,
  enqueueDraftPhoto,
  enqueueForItem,
  attachToItem,
  discardDraft,
  removeEntry,
  retryEntry,
  flush,
  startUploadQueue,
} from './uploadQueue';
export type * from './types';
