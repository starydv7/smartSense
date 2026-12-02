import { randomUUID } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';

import { AppError } from '@smartsense/core';
import {
  type NativePermissionResponse,
  type PermissionDefinition,
  requestPermission,
} from '@smartsense/platform';
import type { PhotoServices } from '@smartsense/questionnaire';

const toNative = (response: {
  status: string;
  canAskAgain: boolean;
}): NativePermissionResponse => ({
  status:
    response.status === 'granted' || response.status === 'denied'
      ? response.status
      : 'undetermined',
  canAskAgain: response.canAskAgain,
});

const cameraPermission: PermissionDefinition = {
  kind: 'camera',
  rationale: { title: 'Camera', message: 'The camera is used to photograph prescriptions.' },
  adapter: {
    check: async () => toNative(await ImagePicker.getCameraPermissionsAsync()),
    request: async () => toNative(await ImagePicker.requestCameraPermissionsAsync()),
  },
};

const libraryPermission: PermissionDefinition = {
  kind: 'mediaLibrary',
  rationale: { title: 'Photos', message: 'Your photos are used to choose a prescription image.' },
  adapter: {
    check: async () => toNative(await ImagePicker.getMediaLibraryPermissionsAsync()),
    request: async () => toNative(await ImagePicker.requestMediaLibraryPermissionsAsync()),
  },
};

/**
 * Image rules of the existing backend (`CONSTANTS` in `surveyRowsController (4).js`):
 * JPEG, PNG or WebP, at most 5 MB. Checked on the phone so a photo that the server would
 * refuse is caught while the prescription is still at hand.
 */
export const PRESCRIPTION_IMAGE_TYPES: readonly string[] = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
];
export const MAX_PRESCRIPTION_IMAGE_BYTES = 5 * 1024 * 1024;

/** Returns a problem with the image, or `null` when the server would accept it. */
export function checkPrescriptionImage(image: {
  readonly mimeType: string;
  readonly size: number | null;
}): string | null {
  if (!PRESCRIPTION_IMAGE_TYPES.includes(image.mimeType))
    return 'This file type cannot be uploaded. Use a JPEG, PNG or WebP photo.';
  if (image.size !== null && image.size > MAX_PRESCRIPTION_IMAGE_BYTES)
    return 'The photo is larger than 5 MB. Please take it again.';
  if (image.size === 0) return 'The photo is empty. Please take it again.';
  return null;
}

const extensionFor = (mimeType: string) =>
  mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';

/**
 * Camera and gallery access for photo questions. Permission is requested only when the
 * user chooses to take or pick a photo. The picked image is copied into the app's private
 * documents folder so the draft keeps working after the picker's cache is cleared.
 * No on-device OCR engine is configured, so `recognizeText` is not provided and the
 * user enters medicine names from the photo manually.
 */
export const photoServices: PhotoServices = {
  async capture(source) {
    const permission = await requestPermission(
      source === 'camera' ? cameraPermission : libraryPermission,
    );
    if (!permission.ok) throw permission.error;
    if (permission.value.status !== 'granted') {
      throw new AppError(
        'PERMISSION_DENIED',
        'Permission to use the camera or photos was not given.',
      );
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.7 };
    const result =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
    const asset = result.canceled ? undefined : result.assets[0];
    if (asset === undefined) return null;

    const mimeType = asset.mimeType ?? 'image/jpeg';
    const before = checkPrescriptionImage({ mimeType, size: asset.fileSize ?? null });
    if (before !== null) throw new AppError('VALIDATION', before);

    const folder = new Directory(Paths.document, 'prescriptions');
    folder.create({ idempotent: true, intermediates: true });
    const target = new File(folder, `${randomUUID()}.${extensionFor(mimeType)}`);
    await new File(asset.uri).copy(target);
    const after = checkPrescriptionImage({ mimeType, size: target.size });
    if (after !== null) {
      target.delete();
      throw new AppError('VALIDATION', after);
    }
    return { uri: target.uri, mimeType };
  },
};

/** Reads a stored photo as base64 for the submission payload. */
export function readPhotoAsBase64(uri: string): Promise<string> {
  return new File(uri).base64();
}
