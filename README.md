# WatchParty

Arkadaşınla aynı anda izle, konuş, yazış. İki kişilik, davetli, giriş ve sunucu gerektirmeyen bir izleme odası.

- **Senkron izleme:** YouTube ve `.mp4` / `.m3u8` linkleri ikinizde aynı saniyede oynar.
- **Ekran paylaşımı:** Gömülemeyen siteler için sekme paylaşımı. Kaynak çözünürlük, 60 fps, stereo ses, bit hızı sınırı yok.
- **Sesli sohbet:** Odaya girince kendiliğinden başlar.
- **Sohbet:** Tam ekranda bile mesajlar köşede görünür.
- **Sadece davetli:** Linke giren herkes oda sahibinin onayını bekler. Onaylanan kişi yenilemede tekrar onay beklemez.
- **Bağlantı göstergesi ve sorun giderici:** Sorunun hangi tarafta olduğunu gösterir, tek tıkla ya da otomatik düzeltir.

## Çalıştır

```bash
npm install
npm run dev
```

Yerelde iki kişiyi denemek için oda sahibi normal pencerede, misafir gizli pencerede açılmalı. Aynı tarayıcı profili kullanılırsa ikisi de kendini oda sahibi sanır.

## Vercel'e yayınla

1. Vercel'de **Add New → Project** ile bu GitHub deposunu içe aktar.
2. Framework otomatik olarak **Next.js** seçilir. Ortam değişkeni gerekmez.
3. **Deploy.**

Mikrofon ve ekran paylaşımı yalnızca HTTPS'te çalışır. Vercel'in verdiği adres HTTPS olduğu için ek ayar gerekmez.

## Mimari

```
src/
  app/                       route'lar (ince) + /api/embed-check
  core/
    ui/                      Button, Card, Dialog, Switch, Select, Toast, Wordmark… (cva varyantları)
    ui/icons.ts              Phosphor: sadece kullanılan ikonlar, tekil import
    hooks/                   useFullscreen, useIdle, useMediaQuery…
    lib/                     cn, crypto (HMAC), persisted-store
    realtime/
      contracts.ts           MessageBus, MediaLink, MediaSession (transport'tan bağımsız)
      sdp.ts                 bit hızı ipuçları, kodek sırası, stereo Opus
      codec-support.ts       donanım kodlayıcı tespiti (Media Capabilities)
  features/
    room/                    PeerRoom (PeerJS), davet/onay, kimlik bilgisi, oturum
    call/                    mikrofon, sesli sohbet, lobi
    screen-share/            ScreenBroadcast: kalite, kendini onarma, kesintisiz yenileme
    connection-health/       ölçüm, değerlendirme, otomatik düzeltme, gösterge
    watch/                   link algılama, oynatıcı adaptörleri, senkron
    chat/                    sohbet
    settings/                ses ve yayın ayarları
```

Feature'lar `core/realtime/contracts.ts` arayüzlerine bağlıdır. PeerJS yerine başka bir transport (Supabase, LiveKit) gelirse yalnızca `features/room` değişir.

## Yayın kalitesi

Tarayıcıların WebRTC varsayılanları film için düşüktür:
- Chrome 540p üstünü yaklaşık 2,5 Mbit/sn ile sınırlar.
- Bant tahmini yaklaşık 300 kbit/sn'den başlar.
- Ses mono ve yaklaşık 32 kbit/sn'dir.

WatchParty bunları şöyle aşar:

| Ne | Nasıl |
|---|---|
| Bit hızı tavanı | `RTCRtpSender.setParameters` + SDP `b=AS` / `x-google-max-bitrate` (Maksimum: 50 Mbit/sn) |
| Bulanık başlangıç | `x-google-start-bitrate` (Maksimum: 10 Mbit/sn) |
| İşlemci darboğazı | Donanım kodlayıcı otomatik seçilir (H.264/VP9/AV1, karşı taraf da çözebiliyorsa), yoksa VP8 |
| Film sesi | Stereo Opus, 256 kbit/sn, ses işleme kapalı |
| Akıcılık / netlik | `contentHint` + `degradationPreference` (Dengeli / Netlik / Akıcılık) |
| Kopma | Oturum düşerse yayın kendiliğinden yeniden gönderilir. Yenileme kesintisizdir (yeni oturum gelince eskisi kapanır). |

Yükü paylaşan taraf taşır: kodlama ve yükleme onun bilgisayarında ve bağlantısında olur. İzleyenin indirme hızı da yeterli olmalıdır.

### Bağlantı göstergesi ve sorun giderici

Üst çubuktaki sinyal simgesi iki tarafın istatistiklerini birleştirir: gecikme, paket kaybı, dalgalanma, donma, kodlayıcı, sınırlayan etken (işlemci / bant genişliği) ve doğrudan ya da röle bağlantı. Tıklayınca sorunlar hangi tarafta olduğuyla birlikte listelenir.

- **Düzeltmeyi kimin uyguladığı:** Tamponu izleyen artırır. Kodlayıcı, fps ve kalite ayarları paylaşan tarafta değişir. Panelden basılan düzeltme gerekiyorsa arkadaşa iletilir.
- **Otomatik düzelt** (varsayılan açık):
  - Takılmada tampon artırılır.
  - İşlemci yetmezse önce kodlayıcı değiştirilir, sonra 30 fps'e geçilir, en son netlik önceliğine geçilir.
  - Temiz bir bağlantıda bant tahmini takılı kalırsa yeniden ölçülür.

## Yenileme ve kimlik bilgileri

- Lobi bir kez geçilince sayfa yenilemesi doğrudan odaya döner. Mikrofon son ayarla açılır, video konumu geri yüklenir.
- **Kimlik bilgisi verme:** Oda sahibi bir misafiri onaylayınca rastgele bir gizli anahtar üretir ve şifreli veri kanalından misafire verir.
- **Yeniden bağlanma:** Anahtar bir daha gönderilmez. İki taraf HMAC-SHA256 challenge-response ile birbirini doğrular. Oda kimliğini ele geçiren biri anahtarı bilmediği için misafir onunla konuşmaz.
- Sağ üstteki **Odadan ayrıl** düğmesi otomatik girişi kapatır.

## Video kaynakları

| Kaynak | Senkron |
|---|---|
| YouTube linki | Otomatik |
| `.mp4` / `.webm` / `.m3u8` linki | Otomatik |
| Gömülmeye izin veren site veya `<iframe>` kodu | Elle, "3-2-1" düğmesiyle |
| Gömülmeyi engelleyen site | Ekran (sekme) paylaşımı |

- `/api/embed-check`, sitenin `X-Frame-Options` / `frame-ancestors` başlıklarını okur. Site gömülmeye kapalıysa arayüz ekran paylaşımını önerir.
- DRM'li servisler (Netflix vb.) ekran paylaşımında siyah görünür.

## Bilinen sınırlar

- Bağlantı kurulumu ücretsiz PeerJS sunucusunu kullanır. Ses ve görüntü iki tarayıcı arasında doğrudan ve şifreli (DTLS/SRTP) akar.
- Doğrudan bağlantı kurulamayan ağlarda ücretsiz röle (TURN) sunucusu kullanılır ve hız sınırlı olabilir. Gösterge bu durumu "Röle sunucusu" olarak belirtir.
- Hoparlör seçimi Chrome ve Edge'de çalışır. Diğer tarayıcılarda sistem ses ayarları kullanılır.
