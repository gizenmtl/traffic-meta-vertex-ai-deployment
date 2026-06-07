import React, { useState } from 'react';
import GoldenCaseDemo from "./GoldenCaseDemo";

import axios from 'axios';
import './App.css';


import FlowchartModal from "./FlowchartModal";

import metaModelFlow from "./assets/flowcharts/meta_model.png";
import toplamOluFlow from "./assets/flowcharts/toplam_olu.png";
import toplamYaraliFlow from "./assets/flowcharts/toplam_yarali.png";
import surucuMultitaskFlow from "./assets/flowcharts/surucu_multitask.png";

const apiUrl = process.env.REACT_APP_API_URL;
const apiBaseUrl = apiUrl ? apiUrl.replace(/\/predict\/?$/, '') : '';

function MainPage() {
  const [formData, setFormData] = useState({
  hiz_limiti: '',
  surucu_yasi: '',
  hava_durumu: 'Güneşli',
  yol_tipi: 'Asfalt',
  arac_turu: 'Otomobil',
  kaza_saati: '',
  arac_sayisi: '1',
  hasar_derecesi: 'Hafif Hasar',
  kaza_olus_turu: 'Yandan Çarpma'
});
const [selectedFlow, setSelectedFlow] = useState(null);

  const styles = {
  hero: {
    background: "#263847",
    color: "white",
    padding: "22px 40px 42px",
    boxShadow: "0 8px 24px rgba(15, 23, 42, 0.12)",
  },

  heroNav: {
    maxWidth: "1500px",
    margin: "0 auto",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "20px",
    marginBottom: "26px",
  },

  brand: {
    fontSize: "20px",
    fontWeight: 800,
    letterSpacing: "-0.02em",
    color: "#ffffff",
  },

  navLinks: {
    display: "flex",
    alignItems: "center",
    gap: "14px",
  },

  navLink: {
    textDecoration: "none",
    color: "rgba(255,255,255,0.86)",
    fontSize: "15px",
    fontWeight: 700,
  },

  goldenButton: {
    textDecoration: "none",
    padding: "11px 18px",
    borderRadius: "999px",
    background: "linear-gradient(135deg, #2563eb, #4f46e5)",
    color: "white",
    fontSize: "15px",
    fontWeight: 800,
    boxShadow: "0 10px 24px rgba(37, 99, 235, 0.35)",
    border: "1px solid rgba(255,255,255,0.18)",
  },

  heroContent: {
    textAlign: "center",
  },

  heroTitle: {
    margin: 0,
    fontSize: "32px",
    fontWeight: 800,
    letterSpacing: "0.01em",
  },

  heroSubtitle: {
    marginTop: "12px",
    marginBottom: 0,
    color: "rgba(255,255,255,0.74)",
    fontSize: "17px",
    letterSpacing: "0.02em",
  },

  // burada diğer mevcut style'ların devam edecek
};
const flowcharts = {
  meta: {
    title: "Meta-Model Orkestrasyonu",
    subtitle: "Tüm trafik kaza tahmin sisteminin genel karar akışı",
    image: metaModelFlow,
    description:
      "Bu şema, kaza verilerinin ön işleme, veri temizleme ve öznitelik mühendisliği aşamalarından geçtikten sonra toplam ölü, toplam yaralı ve sürücü ölü/yaralı modellerine nasıl yönlendirildiğini göstermektedir. Nihai tahmin sonuçları, bu alt model çıktılarının meta-model orkestrasyonu altında birlikte değerlendirilmesiyle üretilmektedir.",
  },
  totalDead: {
    title: "Toplam Ölü Modeli",
    subtitle: "Kazadaki toplam ölü sayısı tahmin akışı",
    image: toplamOluFlow,
    description:
      "Bu bileşen, kaza koşullarına bağlı olarak toplam ölü sayısını tahmin etmek için kullanılmaktadır. Model, özellikle hız limiti, araç türü, hasar derecesi, kaza oluş türü, araç sayısı ve çevresel koşullar gibi risk göstergelerini dikkate alan meta-model orkestrasyonunun bir parçasıdır.",
  },
  totalInjured: {
    title: "Toplam Yaralı Modeli",
    subtitle: "Kazadaki toplam yaralı sayısı tahmin akışı",
    image: toplamYaraliFlow,
    description:
      "Bu bileşen, trafik kazası sonucunda oluşabilecek toplam yaralı sayısını tahmin etmektedir. Web arayüzünden gelen sade kullanıcı girdileri, backend tarafında scenario-template mekanizması ile modele uygun tam özellikli girdilere dönüştürülerek bu modele aktarılmaktadır.",
  },
  driverDead: {
    title: "Sürücü Ölü Modeli",
    subtitle: "Sürücü odaklı multi-task model çıktısı",
    image: surucuMultitaskFlow,
    description:
      "Bu çıktı, sürücü odaklı multi-task model tarafından üretilmektedir. Model, sürücünün ölüm durumunu diğer sürücü yaralanma çıktısı ile birlikte ele alarak sürücüye ilişkin kaza sonucunu çok görevli bir yapı içinde tahmin etmektedir.",
  },
  driverInjured: {
    title: "Sürücü Yaralı Modeli",
    subtitle: "Sürücü odaklı multi-task model çıktısı",
    image: surucuMultitaskFlow,
    description:
      "Bu çıktı, sürücü yaralanma durumunu tahmin eden multi-task model bileşeninden elde edilmektedir. Sürücü ölü ve sürücü yaralı çıktıları aynı model ailesi içinde birlikte üretildiği için, iki çıktı arasındaki ilişki meta-model orkestrasyonu kapsamında korunmaktadır.",
  },
};

  const [sonuclar, setSonuclar] = useState(null);
  const [yukleniyor, setYukleniyor] = useState(false);
  const [hata, setHata] = useState('');

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value
    });
  };

  const validateForm = () => {
  const hiz = Number(formData.hiz_limiti);
  const yas = Number(formData.surucu_yasi);
  const saat = Number(formData.kaza_saati);
  const aracSayisi = Number(formData.arac_sayisi);

  if (!Number.isFinite(hiz) || hiz < 30 || hiz > 130) {
    return 'Hız limiti 30 ile 130 km/s arasında olmalıdır.';
  }

  if (!Number.isFinite(yas) || yas < 16 || yas > 100) {
    return 'Sürücü yaşı 16 ile 100 arasında olmalıdır.';
  }

  if (!Number.isFinite(saat) || saat < 0 || saat > 23) {
    return 'Kaza saati 0 ile 23 arasında olmalıdır.';
  }

  if (!Number.isFinite(aracSayisi) || aracSayisi < 1 || aracSayisi > 6) {
    return 'Kazaya karışan araç sayısı 1 ile 6 arasında olmalıdır.';
  }

  if (!formData.hava_durumu) {
    return 'Hava durumu seçilmelidir.';
  }

  if (!formData.yol_tipi) {
    return 'Yol tipi seçilmelidir.';
  }

  if (!formData.arac_turu) {
    return 'Araç türü seçilmelidir.';
  }

  if (!formData.hasar_derecesi) {
    return 'Araç hasar derecesi seçilmelidir.';
  }

  if (!formData.kaza_olus_turu) {
    return 'Kaza oluş türü seçilmelidir.';
  }

  return null;
};

  const tahminEt = async (e) => {
    e.preventDefault();

    
    const validationError = validateForm();

    if (validationError) {
      setHata(validationError);
      setSonuclar(null);
      return;
    }

    setYukleniyor(true);
    setHata('');
    setSonuclar(null);

    try {
      if (!apiUrl) {
        throw new Error(
          'REACT_APP_API_URL tanımlı değil. .env.local veya .env.production dosyasını kontrol edin.'
        );
      }

      const payload = {
      instances: [
        {
          hiz_limiti: Number(formData.hiz_limiti),
          surucu_yasi: Number(formData.surucu_yasi),
          hava_durumu: formData.hava_durumu,
          yol_tipi: formData.yol_tipi,
          arac_turu: formData.arac_turu,
          kaza_saati: Number(formData.kaza_saati),
          arac_sayisi: Number(formData.arac_sayisi),
          hasar_derecesi: formData.hasar_derecesi,
          kaza_olus_turu: formData.kaza_olus_turu
        }
      ]
    };

      const response = await axios.post(apiUrl, payload, {
        headers: {
          'Content-Type': 'application/json'
        }
      });

      const modelCiktisi = response.data.predictions?.[0];

      if (!modelCiktisi) {
        throw new Error('API cevap verdi ancak predictions alanı boş döndü.');
      }

      setSonuclar({
        toplamOlu: modelCiktisi.total_dead ?? 0,
        toplamYarali: modelCiktisi.total_injured ?? 0,
        surucuOlu: modelCiktisi.driver_dead ?? 0,
        surucuYarali: modelCiktisi.driver_injured ?? 0
      });
    } catch (error) {
      console.error('Tahminleme hatası:', error);

      setHata(
      error?.response?.data?.error ||
      error?.response?.data?.message ||
      error?.response?.data?.detail ||
      error?.message ||
      'Tahminleme sırasında bir hata oluştu veya API bağlantısı kurulamadı.'
    );
    } finally {
      setYukleniyor(false);
    }
  };

  return (
    <div className="App">
      <section style={styles.hero}>
  <div style={styles.heroNav}>
    <div style={styles.brand}>
      Trafik Kaza Tahmin Sistemi
    </div>

    <div style={styles.navLinks}>
      <a href="/" style={styles.navLink}>
        Ana Sayfa
      </a>

      <a
        href="/golden-cases"
        target="_blank"
        rel="noreferrer"
        style={styles.goldenButton}
      >
        Golden Case Demo
      </a>
    </div>
  </div>

  <div style={styles.heroContent}>
    <h1 style={styles.heroTitle}>Trafik Kazası Tahminleme Sistemi</h1>
    <p style={styles.heroSubtitle}>
      TÜBİTAK 1001 - Vertex AI Destekli Meta Model Canlı Uygulaması
    </p>
  </div>
</section>

      <div className="container">
        <div className="form-card">
          <h2>Kaza Parametreleri</h2>

          <form onSubmit={tahminEt}>
            <div className="form-group">
              <label>Hız Limiti (km/s)</label>
              <input
                type="number"
                name="hiz_limiti"
                min="20"
                max="130"
                value={formData.hiz_limiti}
                onChange={handleChange}
                required
              />
            </div>

            <div className="form-group">
              <label>Sürücü Yaşı</label>
              <input
                type="number"
                name="surucu_yasi"
                min="16"
                max="100"
                value={formData.surucu_yasi}
                onChange={handleChange}
                required
              />
            </div>

            <div className="form-group">
              <label>Hava Durumu</label>
              <select
                name="hava_durumu"
                value={formData.hava_durumu}
                onChange={handleChange}
              >
                <option value="Güneşli">Güneşli</option>
                <option value="Yağmurlu">Yağmurlu</option>
                <option value="Karlı">Karlı</option>
                <option value="Sisli">Sisli</option>
              </select>
            </div>

            <div className="form-group">
              <label>Yol Tipi</label>
              <select
                name="yol_tipi"
                value={formData.yol_tipi}
                onChange={handleChange}
              >
                <option value="Asfalt">Asfalt</option>
                <option value="Stabilize">Stabilize</option>
                <option value="Toprak">Toprak</option>
              </select>
            </div>

            <div className="form-group">
              <label>Araç Türü</label>
              <select
                name="arac_turu"
                value={formData.arac_turu}
                onChange={handleChange}
              >
                <option value="Otomobil">Otomobil</option>
                <option value="Motosiklet">Motosiklet</option>
                <option value="Kamyon">Kamyon</option>
                <option value="Otobüs">Otobüs</option>
                <option value="Minibüs">Minibüs</option>
              </select>
            </div>

            <div className="form-group">
              <label>Kazaya Karışan Araç Sayısı</label>
              <input
                type="number"
                name="arac_sayisi"
                min="1"
                max="6"
                value={formData.arac_sayisi}
                onChange={handleChange}
                required
              />
            </div>

            <div className="form-group">
              <label>Araç Hasar Derecesi</label>
              <select
                name="hasar_derecesi"
                value={formData.hasar_derecesi}
                onChange={handleChange}
              >
                <option value="Hasarsız">Hasarsız</option>
                <option value="Hafif Hasar">Hafif Hasar</option>
                <option value="Fonksiyonel Hasar">Fonksiyonel Hasar</option>
                <option value="Hareket Edemez">Hareket Edemez</option>
                <option value="Ağır Hasar">Ağır Hasar</option>
              </select>
            </div>

            <div className="form-group">
              <label>Kaza Oluş Türü</label>
              <select
                name="kaza_olus_turu"
                value={formData.kaza_olus_turu}
                onChange={handleChange}
              >
                <option value="Yandan Çarpma">Yandan Çarpma</option>
                <option value="Karşılıklı Çarpışma">Karşılıklı Çarpışma</option>
                <option value="Arkadan Çarpma">Arkadan Çarpma</option>
                <option value="Yayaya Çarpma">Yayaya Çarpma</option>
                <option value="Devrilme/Savrulma/Takla">Devrilme/Savrulma/Takla</option>
                <option value="Yoldan Çıkma">Yoldan Çıkma</option>
                <option value="Engel/Cisim ile Çarpışma">Engel/Cisim ile Çarpışma</option>
              </select>
            </div>



            <div className="form-group">
              <label>Kaza Saati</label>
              <input
                type="number"
                name="kaza_saati"
                min="0"
                max="23"
                value={formData.kaza_saati}
                onChange={handleChange}
                required
              />
            </div>

            

            <button type="submit" className="submit-btn" disabled={yukleniyor}>
              {yukleniyor ? 'Hesaplanıyor...' : 'Analiz Et ve Tahminle'}
            </button>
          </form>

          {hata && <p className="error-msg">{hata}</p>}
        </div>

          <div className="result-card">
          <div className="result-header-row">
            <h2>Tahmin Sonuçları</h2>

            <button
              type="button"
              className="architecture-btn"
              onClick={() => setSelectedFlow(flowcharts.meta)}
            >
              Model Mimarisi
            </button>
          </div>

          {!sonuclar && !yukleniyor && (
            <p className="placeholder-text">
              Sonuçları görmek için soldaki formu doldurup gönderin.
            </p>
          )}

          {yukleniyor && (
            <p className="placeholder-text">
              Vertex AI üzerindeki meta model çalışıyor...
            </p>
          )}

          {sonuclar && (
            <div className="results-grid">
              <div
                className="result-box alert clickable-result"
                onClick={() => setSelectedFlow(flowcharts.totalDead)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter") setSelectedFlow(flowcharts.totalDead);
                }}
                title="Toplam ölü modeli akış şemasını görüntüle"
              >
                <h3>Toplam Ölü</h3>
                <span className="number">{sonuclar.toplamOlu}</span>
                <span className="model-flow-hint">Model akışını görüntüle</span>
              </div>

              <div
                className="result-box warning clickable-result"
                onClick={() => setSelectedFlow(flowcharts.totalInjured)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter") setSelectedFlow(flowcharts.totalInjured);
                }}
                title="Toplam yaralı modeli akış şemasını görüntüle"
              >
                <h3>Toplam Yaralı</h3>
                <span className="number">{sonuclar.toplamYarali}</span>
                <span className="model-flow-hint">Model akışını görüntüle</span>
              </div>

              <div
                className="result-box info clickable-result"
                onClick={() => setSelectedFlow(flowcharts.driverDead)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter") setSelectedFlow(flowcharts.driverDead);
                }}
                title="Sürücü ölü modeli akış şemasını görüntüle"
              >
                <h3>Sürücü Ölü</h3>
                <span className="number">{sonuclar.surucuOlu}</span>
                <span className="model-flow-hint">Model akışını görüntüle</span>
              </div>

              <div
                className="result-box info clickable-result"
                onClick={() => setSelectedFlow(flowcharts.driverInjured)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter") setSelectedFlow(flowcharts.driverInjured);
                }}
                title="Sürücü yaralı modeli akış şemasını görüntüle"
              >
                <h3>Sürücü Yaralı</h3>
                <span className="number">{sonuclar.surucuYarali}</span>
                <span className="model-flow-hint">Model akışını görüntüle</span>
              </div>
            </div>
          )}
        </div>
      </div>

      <footer className="footer">
        <p>2026 | © Vertex AI Destekli Trafik Kazası Meta Modeli</p>
        <a className="admin-link" href="/admin">Yönetici Girişi</a>
      </footer>

      <FlowchartModal
        flow={selectedFlow}
        onClose={() => setSelectedFlow(null)}
      />
    </div>
  );
}

function AdminPage() {
  const [adminToken, setAdminToken] = useState('');
  const [isLoggedIn, setIsLoggedIn] = useState(
    sessionStorage.getItem('traffic_meta_admin_logged_in') === 'true'
  );

  const [modelStatus, setModelStatus] = useState(null);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminMessage, setAdminMessage] = useState('');
  const [adminError, setAdminError] = useState('');

  const [activeModel, setActiveModel] = useState(null);
  const [modelInfoLoading, setModelInfoLoading] = useState(false);

  const girisYap = (e) => {
    e.preventDefault();

    if (!adminToken.trim()) {
      setAdminError('Admin token girilmelidir.');
      return;
    }

    sessionStorage.setItem('traffic_meta_admin_logged_in', 'true');
    sessionStorage.setItem('traffic_meta_admin_token', adminToken);
    setIsLoggedIn(true);
    setAdminError('');
    setAdminMessage('Admin paneline giriş yapıldı.');
  };

  const cikisYap = () => {
    sessionStorage.removeItem('traffic_meta_admin_logged_in');
    sessionStorage.removeItem('traffic_meta_admin_token');
    setIsLoggedIn(false);
    setAdminToken('');
    setModelStatus(null);
    setAdminMessage('');
    setAdminError('');
  };

  const getStoredToken = () => {
    return sessionStorage.getItem('traffic_meta_admin_token') || adminToken;
  };

  const aktifModeliGetir = async () => {
  setModelInfoLoading(true);
  setAdminMessage('');
  setAdminError('');

  try {
    const token = getStoredToken();

    if (!token || !token.trim()) {
      throw new Error('Aktif model bilgisini görmek için admin token gereklidir.');
    }

    if (!apiBaseUrl) {
      throw new Error('API base URL bulunamadı.');
    }

    const response = await axios.get(`${apiBaseUrl}/admin/model/current`, {
      headers: {
        'x-admin-token': token
      }
    });

    setActiveModel(response.data.activeModel);
    setAdminMessage('Aktif model bilgisi başarıyla alındı.');
  } catch (error) {
    console.error('Aktif model bilgisi alma hatası:', error);

    setAdminError(
      error?.response?.data?.detail ||
      error?.response?.data?.error ||
      error?.message ||
      'Aktif model bilgisi alınamadı.'
    );
  } finally {
    setModelInfoLoading(false);
  }
};

  const durumKontrolEt = async () => {
    setAdminLoading(true);
    setAdminMessage('');
    setAdminError('');

    try {
      if (!apiBaseUrl) {
        throw new Error('API base URL bulunamadı.');
      }

      const response = await axios.get(`${apiBaseUrl}/model/status`);
      setModelStatus(response.data);
      setAdminMessage(response.data.message || 'Model durumu alındı.');
    } catch (error) {
      console.error('Model durum hatası:', error);
      setAdminError(
        error?.response?.data?.detail ||
        error?.response?.data?.error ||
        error?.message ||
        'Model durumu alınamadı.'
      );
    } finally {
      setAdminLoading(false);
    }
  };

 const modeliBaslat = async () => {
  setAdminLoading(true);
  setAdminMessage('');
  setAdminError('');

  try {
    const token = getStoredToken();

    if (!token || !token.trim()) {
      throw new Error('Modeli başlatmak için admin token gereklidir.');
    }

    if (!apiBaseUrl) {
      throw new Error('API base URL bulunamadı.');
    }

    const response = await axios.post(
      `${apiBaseUrl}/admin/model/start`,
      {},
      {
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': token
        }
      }
    );

   // console.log('Model start response:', response.data);

    setAdminMessage(
      response.data.message ||
      'Model başlatma isteği gönderildi. Vertex AI üzerinde hazır olması birkaç dakika sürebilir.'
    );

    setModelStatus({
      status: response.data.status || 'STARTING',
      message:
        response.data.message ||
        'Model başlatma isteği gönderildi. 45 saniye sonra durum otomatik kontrol edilecek.',
      deployedModelId: response.data.deployedModelId || null,
      availableReplicaCount: response.data.availableReplicaCount || 0
    });

    setTimeout(() => {
      durumKontrolEt();
    }, 45000);

  } catch (error) {
    console.error('Model başlatma hatası:', error);

    setAdminError(
      error?.response?.data?.detail ||
      error?.response?.data?.error ||
      error?.message ||
      'Model başlatılamadı.'
    );
  } finally {
    setAdminLoading(false);
  }
};

  const modeliDurdur = async () => {
  setAdminLoading(true);
  setAdminMessage('');
  setAdminError('');

  try {
    const token = getStoredToken();

    if (!token || !token.trim()) {
      throw new Error('Modeli durdurmak için admin token gereklidir.');
    }

    if (!apiBaseUrl) {
      throw new Error('API base URL bulunamadı.');
    }

    const response = await axios.post(
      `${apiBaseUrl}/admin/model/stop`,
      {},
      {
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': token
        }
      }
    );

  //  console.log('Model stop response:', response.data);

    setAdminMessage(
      response.data.message ||
      'Model durdurma isteği gönderildi. Kapanma işlemi kısa süre içinde tamamlanacaktır.'
    );

    setModelStatus({
      status: response.data.status || 'STOPPING',
      message:
        response.data.message ||
        'Model durdurma isteği gönderildi. 45 saniye sonra durum otomatik kontrol edilecek.',
      deployedModelId: response.data.deployedModelId || null,
      availableReplicaCount: response.data.availableReplicaCount || 0
    });

    setTimeout(() => {
      durumKontrolEt();
    }, 45000);

  } catch (error) {
    console.error('Model durdurma hatası:', error);

    setAdminError(
      error?.response?.data?.detail ||
      error?.response?.data?.error ||
      error?.message ||
      'Model durdurulamadı.'
    );
  } finally {
    setAdminLoading(false);
  }
};

  const statusClassName = () => {
    if (!modelStatus?.status) return 'status-badge neutral';
    if (modelStatus.status === 'READY') return 'status-badge ready';
    if (modelStatus.status === 'STARTING') return 'status-badge starting';
    if (modelStatus.status === 'STOPPING') return 'status-badge starting';
    if (modelStatus.status === 'STOPPED') return 'status-badge stopped';
    return 'status-badge neutral';
  };

  if (!isLoggedIn) {
    return (
      <div className="admin-page">
        <div className="admin-login-card">
          <h1>Yönetici Girişi</h1>
          <p>
            Bu alan yalnızca Vertex AI modelini başlatmak, durdurmak ve durumunu
            kontrol etmek için kullanılır.
          </p>

          <form onSubmit={girisYap}>
            <div className="form-group">
              <label>Admin Token</label>
              <input
                type="password"
                value={adminToken}
                onChange={(e) => setAdminToken(e.target.value)}
                placeholder="Admin token değerini girin"
                required
              />
            </div>

            <button type="submit" className="submit-btn">
              Giriş Yap
            </button>
          </form>

          {adminError && <p className="error-msg">{adminError}</p>}

          <a className="back-link" href="/">
            Ana sayfaya dön
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="admin-page">
      <div className="admin-dashboard">
        <div className="admin-dashboard-header">
          <div>
            <h1>Model Yönetim Paneli</h1>
            <p>Vertex AI endpoint yaşam döngüsü kontrol paneli</p>
          </div>

          <div className="admin-header-actions">
            <a className="back-link" href="/">
              Ana sayfa
            </a>
            <button className="logout-btn" onClick={cikisYap}>
              Çıkış Yap
            </button>
          </div>
        </div>
        
        <div className="admin-card standalone">
          <h2>Vertex AI Model Durumu</h2>

          <div className="status-row">
            <span className={statusClassName()}>
              {modelStatus?.status || 'UNKNOWN'}
            </span>

            <button
              type="button"
              className="secondary-btn"
              onClick={durumKontrolEt}
              disabled={adminLoading}
            >
              Durumu Kontrol Et
            </button>
          </div>

          {modelStatus && (
            <div className="status-details">
              <p><strong>Mesaj:</strong> {modelStatus.message}</p>
              <p><strong>Replica:</strong> {modelStatus.availableReplicaCount ?? 0}</p>
              <p><strong>Deployed Model ID:</strong> {modelStatus.deployedModelId || '-'}</p>
            </div>
          )}

          <div className="admin-actions">
            <button
              type="button"
              className="start-btn"
              onClick={modeliBaslat}
              disabled={adminLoading}
            >
              {adminLoading ? 'İşlem Yapılıyor...' : 'Modeli Başlat'}
            </button>

            <button
              type="button"
              className="stop-btn"
              onClick={modeliDurdur}
              disabled={adminLoading}
            >
              Modeli Durdur
            </button>
          </div>

          {adminMessage && <p className="success-msg">{adminMessage}</p>}
          {adminError && <p className="error-msg">{adminError}</p>}

          <p className="cost-note">
            Model READY durumundayken Vertex AI üzerinde aktif kaynak çalışır.
            Demo veya test bittikten sonra modeli durdurmayı unutmayın.
          </p>
        </div>

        <div className="admin-card standalone model-registry-card">
          <h2>Aktif Model Registry Bilgisi</h2>

          <p className="admin-desc">
            Bu alan, backend’in modeli başlatırken Cloud Storage üzerindeki latest_model.json dosyasından okuduğu aktif model bilgisini gösterir.
          </p>

          <button
            type="button"
            className="secondary-btn"
            onClick={aktifModeliGetir}
            disabled={modelInfoLoading}
          >
            {modelInfoLoading ? 'Model Bilgisi Alınıyor...' : 'Aktif Model Bilgisini Getir'}
          </button>

          {activeModel && (
            <div className="model-info-grid">
              <div>
                <strong>Model ID</strong>
                <span>{activeModel.modelId || '-'}</span>
              </div>

              <div>
                <strong>Display Name</strong>
                <span>{activeModel.displayName || '-'}</span>
              </div>

              <div>
                <strong>Version</strong>
                <span>{activeModel.version || '-'}</span>
              </div>

              <div>
                <strong>Status</strong>
                <span>{activeModel.status || '-'}</span>
              </div>

              <div>
                <strong>Source</strong>
                <span>{activeModel.source || '-'}</span>
              </div>

              <div>
                <strong>Updated At</strong>
                <span>{activeModel.updatedAt || '-'}</span>
              </div>

              <div className="model-info-wide">
                <strong>Notes</strong>
                <span>{activeModel.notes || '-'}</span>
              </div>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}

function App() {
  const path = window.location.pathname;

  if (path === "/golden-cases") {
    return <GoldenCaseDemo />;
  }

  if (path === '/admin') {
    return <AdminPage />;
  }

   return <MainPage />;

  
}

export default App;