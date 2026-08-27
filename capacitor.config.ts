import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.brixonitaly.app',
  appName: 'Brixon Italy',
  // SSR client build output. Contents are unused at runtime because the app
  // loads the hosted site via server.url; Capacitor only needs a valid folder.
  webDir: 'dist/client',
  server: {
    // Open straight to sign-in, not the public marketing home at "/".
    url: 'https://app.brixonitaly.com/login',
    cleartext: false,
  },
  plugins: {
    SplashScreen: {
      backgroundColor: '#2C3C63',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
      launchAutoHide: true,
    },
  },
}

export default config
