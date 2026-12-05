# WatchParty

Arkadaşınla aynı anda izle, konuş, yazış. İki kişilik, davetli, giriş ve sunucu gerektirmeyen bir izleme odası.

- **Senkron izleme:** YouTube ve `.mp4` / `.m3u8` linkleri ikinizde aynı saniyede oynar.
- **Ekran paylaşımı:** Gömülemeyen siteler için sekme paylaşımı. Kaynak çözünürlük, 60 fps, stereo ses; çözünürlük ve bit hızı yayın boyunca sabit. Paylaşan da yayını odanın içinde, izleyenle aynı şekilde görür.
- **Sesli sohbet:** Odaya girince kendiliğinden başlar. Görüntünün sol üstünde kim konuşuyorsa parlar, her kişinin yanında ping'i yazar. Arkadaşın konuşurken film sesi kısılır; en temiz ses için kulaklık önerilir.
- **Sohbet:** Yeni mesajlar 10 saniye boyunca görüntünün sağ altında belirir. Başka sekmeye geçince sesli sohbet ve mesajlar her şeyin üstünde duran mini pencerede (Picture-in-Picture) görünür.
- **Sadece davetli, iki kişilik:** Linke giren oda sahibinin onayını bekler, onaylanan kişi yenilemede tekrar beklemez. Oda doluyken gelen üçüncü kişi doğrudan "Oda dolu" görür.
- **Bağlantı göstergesi ve sorun giderici:** Uyarı yalnızca görüntü gerçekten takılınca çıkar. Sorunun hangi tarafta olduğunu gösterir, tek tıkla ya da otomatik düzeltir.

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

### Oda metrikleri (isteğe bağlı)

Açık oda sayısı, odaların ne kadar açık kaldığı ve odaya girenler Upstash Redis'te tutulur. Açmak için Upstash'te bir Redis veritabanı oluştur ve REST bilgilerini ortam değişkeni olarak ekle (Vercel Storage'dan bağlanırsa `KV_REST_API_*` adlarıyla kendiliğinden eklenir):

```
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=
```

Değişkenler yoksa metrik toplanmaz, uygulama aynen çalışır. Odadaki her sekme dakikada bir kısa sinyal gönderir; kapanınca "ayrıldı" bildirir. Saklananlar: oda kimliği, odada kullanılan isim, tarayıcı / işletim sistemi / cihaz türü (istekteki User-Agent'tan), giriş-çıkış zamanları. IP adresi saklanmaz. Oda ve kişi kayıtları son görülmeden 48 saat sonra silinir. Kalıcı olan yalnızca her ayın farklı oda ve kişi sayısıdır; kimlikler saklanmadan sayılır (Redis HyperLogLog).

Vercel'de değişkenler **Production** ortamına eklenmeli ve eklendikten sonra yeniden deploy edilmeli (çalışan deploy yeni değişkenleri görmez). Kontrol: sitede `/api/presence` adresini aç; `{"metrics":"on","env":"production"}` görünüyorsa kayıt alınıyor, `"off"` ise değişkenler o deploy'da yok.

`npm run dev` (ve Vercel preview) aynı veritabanına yazar ama kayıtlar test olarak işaretlenir: listelerde "LOCAL TEST" / "PREVIEW" etiketiyle görünür, kalıcı aylık sayılara girmez.

## Mimari

```
src/
  app/                       route'lar (ince) + /api/embed-check, /api/presence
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
    home/                    ana sayfa başlığı (Framer Motion)
    tv/                      TV sahnesi: ana sayfa, lobi ve bekleme ekranları; odaya giriş geçişi
    room/                    PeerRoom (PeerJS), davet/onay, oda dolu, kimlik bilgisi, mini pencere
    call/                    mikrofon, ses temizleme, sesli sohbet, konuşma göstergesi, lobi
    screen-share/            ScreenBroadcast: sabit bit hızı, kendini onarma, kesintisiz yenileme
    connection-health/       ölçüm, değerlendirme, otomatik düzeltme, gösterge
    watch/                   link algılama, oynatıcı adaptörleri, senkron
    chat/                    sohbet
    settings/                ses ve yayın ayarları
    metrics/                 oda sinyali (usePresence) + Upstash REST istemcisi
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
| Sabit bit hızı | `x-google-start/min/max-bitrate` aynı değer + `b=AS` + `RTCRtpSender.setParameters`. Değer yakalanan boyuttan hesaplanır: 1080p60 ≈ 15, 1440p60 ≈ 26, 4K en çok 35 Mbit/sn |
| İşlemci darboğazı | Donanım kodlayıcı otomatik seçilir (H.264/VP9/AV1, karşı taraf da çözebiliyorsa), yoksa VP8 |
| Film sesi | Stereo Opus, 256 kbit/sn, ses işleme kapalı |
| Sabit görüntü | `degradationPreference: maintain-framerate-and-resolution` (desteklemeyen tarayıcıda `maintain-resolution`). Diğer öncelikler: Netlik / Akıcılık / Uyarlanır |
| Kopma | Oturum düşerse yayın kendiliğinden yeniden gönderilir. Yenileme kesintisizdir (yeni oturum gelince eskisi kapanır). |

Yükü paylaşan taraf taşır: kodlama ve yükleme onun bilgisayarında ve bağlantısında olur. İzleyenin indirme hızı da yeterli olmalıdır.

### Ses

- Mikrofon yankı engellemesiz açılır: tarayıcının yankı engelleyicisi hoparlörden çıkan filmle boğuşup konuşmayı kesiyordu. Kulaklıksız kullanımda yankı olabilir.
- Paylaşılan ekranın sesi doğrudan WebRTC yolundan çalınır (en düşük gecikme).
- Arkadaşın konuşurken film sesi kısılır (Ayarlar → Ses → "Konuşurken yayını kıs"). Kendi mikrofonun filmi de duyduğu için kendi sesin saymaz.
- Tüm ekran sistem sesiyle paylaşılırken `restrictOwnAudio` bu sekmenin sesini (arkadaşının sesini) yayına katmaz.

### Bağlantı göstergesi ve sorun giderici

Üst çubuktaki sinyal simgesi iki tarafın istatistiklerini birleştirir: gecikme, paket kaybı, dalgalanma, donma, kodlayıcı, sınırlayan etken (işlemci / bant genişliği) ve doğrudan ya da röle bağlantı. Tıklayınca sorunlar hangi tarafta olduğuyla birlikte listelenir.

Seviyeyi yalnızca izleyenin gördüğü şeyler düşürür: donma, atlanan kareler, çöken kare hızı. Kayıp, dalgalanma ve röle bağlantısı görüntüyü bozmadıkça bilgi olarak kalır. Bir sorun iki ölçüm üst üste sürmeden gösterilmez. İzleyen sekme gizliyken ya da görüntü durmuşken donma sayılmaz.

- **Düzeltmeyi kimin uyguladığı:** Tamponu izleyen artırır. Kodlayıcı, fps ve kalite ayarları paylaşan tarafta değişir. Panelden basılan düzeltme gerekiyorsa arkadaşa iletilir.
- **Otomatik düzelt** (varsayılan açık):
  - Takılmada tampon artırılır.
  - İşlemci yetmezse önce kodlayıcı değiştirilir, sonra 30 fps'e geçilir.
  - Uyarlanır önceliklerde, temiz bir bağlantıda bant tahmini takılı kalırsa yeniden ölçülür.

## Yenileme ve kimlik bilgileri

- Lobi bir kez geçilince sayfa yenilemesi doğrudan odaya döner. Mikrofon son ayarla açılır, video konumu geri yüklenir.
- **Kimlik bilgisi verme:** Oda sahibi bir misafiri onaylayınca rastgele bir gizli anahtar üretir ve şifreli veri kanalından misafire verir.
- **Yeniden bağlanma:** Anahtar bir daha gönderilmez. İki taraf HMAC-SHA256 challenge-response ile birbirini doğrular. Oda kimliğini ele geçiren biri anahtarı bilmediği için misafir onunla konuşmaz.
- Sağ üstteki **Odadan ayrıl** düğmesi otomatik girişi kapatır.
- **Donan bağlantı:** İki taraf 3 saniyede bir birbirine sinyal yollar. 12 saniye boyunca hiçbir şey gelmezse bağlantı ölü sayılır (tarayıcı bunu çoğu zaman bildirmez) ve kapatılır: misafir yeniden bağlanır, oda sahibi bekler. Ağ değişince sinyal sunucusu bağlantısı da tazelenir.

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
