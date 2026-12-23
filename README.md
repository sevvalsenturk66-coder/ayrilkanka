# Ayrıl Kanka!
Kız gecesinin kırmızı bayrak oyunu. Kart çek, yaşadıysan puanı al, sınıra (750) ilk ulaşan kaybeder.

Oyunun kendisi tek sayfa: `index.html`. Aynı dosya hem web sitesi (GitHub Pages) hem de telefon uygulaması olarak çalışır.

## Telefon uygulaması (Capacitor)
`ios/` ve `android/` klasörleri gerçek uygulama projeleridir. Oyunda bir şey değiştikten sonra:

```
npm install
npm run sync      # index.html'i uygulamalara kopyalar
```

### iPhone (Mac + Xcode gerekir)
1. App Store'dan **Xcode**'u kur.
2. Terminalde bu klasörde `npm install` ve sonra `npm run ios` çalıştır. Xcode açılır.
3. iPhone'u kabloyla bağla, üstten cihazını seç, ▶ ile çalıştır. Ücretsiz Apple hesabıyla kendi telefonunda 7 gün denenebilir.
4. App Store'a göndermek için Apple Developer Program (yıllık 99 $) gerekir.

### Android
- Her güncellemede GitHub **Actions** sekmesinde "Android test APK" çalışır; en son çalışmanın altındaki **ayril-kanka-debug-apk** dosyası indirilip Android telefona kurulabilir.
- Google Play'e göndermek için Google Play Console (tek seferlik 25 $) gerekir.

## Uygulama ikonu ve açılış ekranı
Kaynakları `assets/` klasöründe. Değiştirince: `npx @capacitor/assets generate`.
