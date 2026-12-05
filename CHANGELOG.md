# Değişiklikler

## Yayınlanmadı

### Sıra
- Ortak izleme sırası: ikiniz de aynı listeyi görür, sürükleyerek (ya da ok tuşlarıyla) sıralarsınız. Kontrol çubuğundaki sıra düğmesi listeyi açar; şimdi oynat, çıkar, temizle.
- YouTube ya da video dosyası bitince sıradaki kendiliğinden başlar. Sıra sayfa yenilenince kaybolmaz.
- Sohbete atılan https linklerinin altında "Aç" (direkt yayına) ve bir şey oynarken "Sıraya ekle". Linkler tıklanabilir.
- Link kutusunda (boş ekran ve video üstü) "Sıraya ekle" düğmesi. Boş ekranda sıradakiler varsa "Başlat".
- YouTube videolarının başlığı ve küçük resmi sırada ve oynatıcının altında görünür.

### Bağlantı
- Donan oda kendiliğinden toparlanır: 12 saniye boyunca karşıdan hiçbir şey gelmezse bağlantı ölü sayılır, misafir yeniden bağlanır, oda sahibi bekler. Önceden ölü bağlantı iki tarafta da "bağlı" görünüyordu; sayfayı yenileyen odada tek kalıyor, karşı taraf onu hâlâ odada görüyordu.
- Sinyal sunucusu koparsa artan aralıklarla yeniden bağlanılır; ağ değişince (Wi-Fi, uykudan uyanma) hemen tazelenir. Açılmayan ya da cevapsız kalan bağlantı denemeleri bırakılıp yeniden denenir.
- Sunucu bağlantısı yokken bağlanmaya çalışmak odayı "Bağlantı kurulamadı" hatasına düşürmez.

### Metrikler
- Oda metrikleri (Upstash Redis, isteğe bağlı): açık oda sayısı, odaların ne kadar açık kaldığı, odaya girenlerin adı, tarayıcısı, işletim sistemi ve cihaz türü. Odadaki sekme dakikada bir sinyal gönderir, kapanınca ayrıldığını bildirir; ortam değişkenleri yoksa hiçbir şey gönderilmez.
- Kayıtlar 48 saat sonra silinir; kalıcı olarak yalnızca aylık oda ve kişi sayısı tutulur (kimlik saklamadan).
- Geliştirme ortamından (`npm run dev`) ve preview deploy'lardan gelen kayıtlar test olarak işaretlenir ("LOCAL TEST" / "PREVIEW"); aylık sayılara girmez.
- `/api/presence` adresi metriklerin o deploy'da açık olup olmadığını gösterir (`metrics: on/off`).

### Ses
- Ses temizleme varsayılan kapalı; eski ayarlar da bir kereliğine kapatılır.
- Yankı engelleme ayarı kaldırıldı: mikrofon hep yankı engellemesiz açılır. Film sesi yalnızca arkadaşın konuşurken kısılır.

### Arayüz
- Odaya ilk girişte tanıtım turu: ekran kararır, sırayla link kutusu, ekran paylaşımı, mikrofon ve kamera, ayarlar, sıra, sohbet, mini pencere, davet linki ve yardım öne çıkar. "?" menüsünden tekrar başlatılır.
- TV'nin arkasında çok soluk noktalı duvar (imlecin çevresinde biraz belirginleşir) ve ekrandan sızan hafif renkli ışık; TV ekranında ve boş sahnede soluk ikon deseni. Boş sahnenin altında soluk WatchParty yazısı. Odanın geri kalanı renksiz.
- Tüm pencereler (Sıra, Ayarlar, Yardım, Bağlantı, katılma isteği) tanıtım kartıyla aynı görünümde: WatchParty yazılı, hafif renkli ikon desenli üst bant ve renkli simge. Açılıp kapanırken yumuşak geçiş.

## 0.3.0 (2026-12-04)

### Kamera
- Kamera açılabiliyor. Öncelik sırası: yayının kalitesi ve akıcılığı > ses > kamera > mesaj.
- İnternet zorlanınca önce kamera kısılır (720p → 180p), yetmezse duraklar; düzelince kendiliğinden geri gelir. Biri ekran paylaşırken kamera en fazla 360p.
- Kenar çubuğu Ses / Görüntü / Mesaj olarak bölünür. Görüntü alanı videonun oranına göre boyutlanır, sürükleyerek büyütülür.
- Tiyatro, tam ekran ve telefonda kameralar yayının sağ üstünde küçük kutucuk; dokununca büyür.
- Telefon dik tutulunca görüntü dikey (9:16), döndürünce kendiliğinden yatay olur.

### Ses
- Yapay zekâ ses temizleme (RNNoise): fan, klima, klavye sesi temizlenir. Ayarlar > Ses: Kapalı / Standart / Güçlü.
- Ses patlaması ve cızırtıyı önleyen sınırlayıcı. Temizleme yüklenemezse ses kesilmez, normal mikrofona döner.
- Arkadaşın yeni sekmeden dönünce mikrofon durumu yeniden gönderilir.

### Arayüz
- Telefonda TV ekranı çentik ve alt çubuk boşluklarına göre tüm yüksekliği kaplar; içerik sığmazsa TV'nin içinde kayar.
- Gömülmeye izin vermeyen bir linki arkadaşın açtıysa sana paylaşım talimatı değil "paylaşınca burada başlar" mesajı çıkar.
- Bazı isimler için fotoğraflı avatar (liste gizli, sunucu ayarından gelir).

## 0.2.0 (2026-12-02)

### Arayüz
- Ana sayfa, lobi ve bekleme ekranları siyah ekranlı bir TV'nin içinde. TV ara sıra yayın bozulması gibi titrer.
- Odaya girerken TV tam ekrana büyür, sinyal bozulmasıyla odaya geçilir. Lobi ve bekleme ekranında sol üstte "Geri".
- Animasyonlu başlık (Framer Motion), renkli "Party" ve konfeti. Butonlar nötr, renkli olan tek şey "Party".
- Link kutusu izleme alanının ortasında. Sesli sohbet akordeon, sohbet girişi iOS tarzı.
- Sağ üstte yardım (?) penceresi. Ayarlarda ayrı "Sorun giderme" sekmesi.

### İzleme
- Görüntünün sol üstünde Discord tarzı konuşma göstergesi; sağ altta 10 saniye kalan mesajlar.
- Paylaşan kişi yayınını odanın içinde tam boy görür. Paylaşımdan sonra tarayıcı paylaşılan sekmeye atlamaz.
- Başka sekmedeyken her şeyin üstünde duran mini pencere (Document Picture-in-Picture), sekme değişince kendiliğinden açılır.
- Sesli sohbette her kişinin yanında ping.

### Yayın
- Sabit kalite: çözünürlük, kare hızı ve bit hızı yayın boyunca sabit (varsayılan "Sabit" öncelik).
- Bağlantı uyarısı yalnızca görüntü gerçekten takılınca çıkar; gizli sekme ve durmuş görüntü yanlış uyarı vermez.

### Ses
- Kulaklıksız kullanımda yankı: yankı engelleme bilgisayarın çaldığı her sesi temizler, film sesi yankı referansında kalır, konuşurken film sesi kısılır.

### Oda
- Oda iki kişilik: üçüncü kişi doğrudan "Oda dolu" görür, odadakiler etkilenmez.
- Aynı kişi ikinci sekmeden girerse eski sekme durur, iki sekme birbirini düşürmez.
- Tarayıcının geri tuşundan sonra ana sayfa butonları pasif kalmıyor.

## 0.1.0

- İlk sürüm: senkron izleme, yüksek kaliteli ekran paylaşımı, sesli sohbet, sohbet, davet ve onay.
