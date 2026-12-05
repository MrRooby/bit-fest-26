/**
 * Moduł aparatu: publiczne API dla GUI.
 *
 * Start aplikacji (główny komponent):
 *   configureCamera({ getBaseUrl, getUsername });
 *   const recovered = await recoverPendingCapture();   // zdjęcie sprzed ubicia aplikacji
 *   const stopQueue = await startUploadQueue();         // kolejka /api/images
 *
 * Skan AI:
 *   const status = await getIdentificationStatus();     // enabled? max_image_mb?
 *   const shot = await takePhoto({ context: { purpose: 'identify', scanType: 'pcb' } });
 *   if (shot.kind === 'ok') await identify(shot.photo, 'pcb');
 *
 * Zdjęcia do formularza:
 *   const shot = await takePhoto({ bucket: 'pending_uploads', context: { purpose: 'draft', draftId } });
 *   if (shot.kind === 'ok') await enqueueDraftPhoto(draftId, shot.photo);
 *   // ...po utworzeniu rekordu:
 *   await attachToItem(draftId, 'component', newId);
 */
export { configureCamera } from './config';
export { getCameraPermission, ensureCameraPermission, openAppSettings } from './permissions';
export { takePhoto, pickFromGallery, pickManyFromGallery, recoverPendingCapture } from './capture';
export type { CaptureOptions } from './capture';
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
