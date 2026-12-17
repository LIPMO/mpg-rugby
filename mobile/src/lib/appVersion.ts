// Version de l'appli installée (APK / AAB). Sur le web : version du code publié.
import * as Application from 'expo-application';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

export function installedAppVersion(): string {
  if (Platform.OS !== 'web' && Application.nativeApplicationVersion) return Application.nativeApplicationVersion;
  return Constants.expoConfig?.version ?? '0.0.0';
}
