export { type CapabilityName, hasCapability, requireCapability } from './capabilities';
export {
  fetchConnectivity,
  subscribeToConnectivity,
  toConnectivityState,
  UNKNOWN_CONNECTIVITY,
} from './connectivity';
export {
  type AppLifecycleHandlers,
  getAppLifecycleState,
  subscribeToAppState,
  useAppLifecycle,
  useAppLifecycleState,
} from './lifecycle';
export {
  checkPermission,
  type NativePermissionResponse,
  normalizePermission,
  openAppSettings,
  type PermissionAdapter,
  type PermissionDefinition,
  type PermissionRationale,
  requestPermission,
  usePermission,
  type UsePermissionResult,
} from './permissions';
export {
  getPlatformCapabilities,
  getPlatformInfo,
  isAndroid,
  isIOS,
  isWeb,
  platformSelect,
} from './platformInfo';
