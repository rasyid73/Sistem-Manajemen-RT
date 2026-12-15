import fs from 'fs';
import path from 'path';

const rawCsv = `ID_WARGA,NOMOR_KK,NIK,NAMA_LENGKAP,TEMPAT_LAHIR,TANGGAL_LAHIR,JENIS_KELAMIN,AGAMA,PENDIDIKAN,PEKERJAAN,GOLONGAN_DARAH,STATUS_PERKAWINAN,HUBUNGAN_KELUARGA,KEWARGANEGARAAN,NOMOR_PASPOR,NOMOR_KITAS_KITAP,NAMA_AYAH,NAMA_IBU,ALAMAT,RT,RW,DESA_KELURAHAN,KECAMATAN,KABUPATEN_KOTA,PROVINSI,HP_WHATSAPP,STATUS_RUMAH,KETERANGAN,BPJS,BANTUAN_SOSIAL,KENDARAAN,STATUS_WARGA
,3304060205180004,3304061407920002,INDRA BAYU WIDODO,Banjarnegara,14|07|1992,Laki-laki,Islam,SLTA/Sederajat,Karyawan Swasta,B,Kawin,Kepala Keluarga,WNI,,,SARWONO WIDODO,TRI ROHANAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060205180004,3304066006940003,GIGIH FITRIANA DEVI,Banjarnegara,20|06|1994,Perempuan,Islam,DIPLOMA IV/STRATA I,Karyawan Swasta,B,Kawin,Istri,WNI,,,DEWI RETNO SURYANDARI,DEWI RETNO SURYANDARI,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060205180004,3304061805190001,KAENDRAN ARSAKHA WIDODO,Banjarnegara,18|05|2019,Laki-laki,Islam,Tidak/Belum Sekolah,Belum/Tidak Bekerja,,Belum Kawin,Anak,WNI,,,INDRA BAYU WIDODO,GIGIH FITRIANA DEVI,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060205180004,3304065609240002,ADREENA SHAQUEENA WIDODO,Banjarnegara,16|09|2024,Perempuan,Islam,Tidak/Belum Sekolah,Belum/Tidak Bekerja,,Belum Kawin,Anak,WNI,,,INDRA BAYU WIDODO,GIGIH FITRIANA DEVI,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060210080036,3304065210520002,SUHARTINAH,Purbalingga,12/10/1952,Perempuan,Islam,Tidak/Belum Sekolah,Mengurus Rumah Tangga,,Janda/Duda,Kepala Keluarga,WNI,,,KASAN SUWITO,KASAN SUWITO,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060210080036,3304060408790004,TEGUH PRIYONO,Banjarnegara,04|08|1979,Laki-laki,Islam,SLTA/Sederajat,Karyawan Swasta,,Belum Kawin,Anak,WNI,,,KASAN SUWITO,SUHARTINAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060309130006,3304062101710001,SLAMET SUGIARTO,Banjarnegara,21|01|1971,Laki-laki,Islam,SLTP/Sederajat,Buruh Harian Lepas,,Kawin,Kepala Keluarga,WNI,,,SUDIHARJO,KASANAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060309130006,3304064804700003,SUPIYATI,Banjarnegara,08|04|1970,Perempuan,Islam,SLTP/Sederajat,Mengurus Rumah Tangga,,Kawin,Istri,WNI,,,HARJOSUWITO,SARIKEM,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060309130006,3304066107980003,PUPUT SUGIARTI,Banjarnegara,21|07|1998,Perempuan,Islam,SLTA/Sederajat,Belum/Tidak Bekerja,,Belum Kawin,Anak,WNI,,,SLAMET SUGIARTO,SUPIYATI,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060309130006,3304062106030001,AGUNG TRI SUGIARTO,Banjarnegara,21|06|2003,Laki-laki,Islam,SLTA/Sederajat,Pelajar/Mahasiwa,,Belum Kawin,Anak,WNI,,,SLAMET SUGIARTO,SUPIYATI,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304061404120006,3304065412560003 ,SUDARYATI,Banjarnegara,14|12|1956,Perempuan,Islam,Akademi/Diploma III/S.Muda,Pensiunan,O,Janda/Duda,Kepala Keluarga,WNI,,,SOEDARMAN,MOEDJINAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060405100013,3304062507740003,DUL ROCHMAN,Banjarnegara,25|07|1974,Laki-laki,Islam,SLTA/Sederajat,Karyawan Swasta,,Kawin,Kepala Keluarga,WNI,,,MARTAWI,JASIKEM,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060405100013,3304064506760007,SUPRIYATIN,Banjarnegara,05|06|1976,Perempuan,Islam,SLTA/Sederajat,Mengurus Rumah Tangga,,Kawin,Istri,WNI,,,SURIPTO,KARTINI,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060405100013,3304062104990001,ILHAM AJI SAPUTRA,Banjarnegara,21|04|1999,Laki-laki,Islam,SLTA/Sederajat,Karyawan Swasta,B,Belum Kawin,Anak,WNI,,,DUL ROCHMAN,SUPRIYATIN,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060405100013,3304062608050001,RIFQI ALFIN NUR FAIZI,Banjarnegara,26|08|2005,Laki-laki,Islam,SLTA/Sederajat,Belum/Tidak Bekerja,,Belum Kawin,Anak,WNI,,,DUL ROCHMAN,SUPRIYATIN,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060410100007,3304062002770001,PARYONO,Banjarnegara,20|02|1977,Laki-laki,Islam,Tamat SD/Sederajat,Buruh Harian Lepas,,Kawin,Kepala Keluarga,WNI,,,MANGUN,MISKEM,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060410100007,3304065609800002,PARIYAH,Banjarnegara,16|09|1980,Perempuan,Islam,Tamat SD/Sederajat,Mengurus Rumah Tangga,,Kawin,Istri,WNI,,,ATMOPRAYITNO,KASIKEM,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060410100007,3304061803020001,AHMAD YULIANTO,Banjarnegara,18|03|2002,Laki-laki,Islam,SLTA/Sederajat,Karyawan Swasta,,Belum Kawin,Anak,WNI,,,PARYONO,PARIYAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060410100007,3304060905100001,BAYU PRASETYO,Banjarnegara,09|05|2010,Laki-laki,Islam,Belum Tamat SD/Sederajat,Pelajar/Mahasiwa,,Belum Kawin,Anak,WNI,,,PARYONO,PARIYAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060410100007,3304061108150001,FAIZ ADITYA RAMADHAN,Banjarnegara,11|08|2015,Laki-laki,Islam,Belum Tamat SD/Sederajat,Pelajar/Mahasiwa,,Belum Kawin,Anak,WNI,,,PARYONO,PARIYAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060501170005,3304062505670004,JUNAEDI,Banjarnegara,25|05|1967,Laki-laki,Islam,SLTP/Sederajat,Buruh Harian Lepas,,Kawin,Kepala Keluarga,WNI,,,SANMIARJI,SATINEM,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060501170005,3304065609720002,DWI WINARNI,Banjarnegara,16|09|1972,Perempuan,Islam,SLTA/Sederajat,Mengurus Rumah Tangga,,Kawin,Istri,WNI,,,CHOLIL,SUWARTI,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060501170005,3304060805970002,RIZAL DWI JUNIARTO,Banjarnegara,08|05|1997,Laki-laki,Islam,DIPLOMA IV/STRATA I,Karyawan Swasta,,Belum Kawin,Anak,WNI,,,JUNAEDI,DWI WINARNI,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060501170005,3304065209040001,ANGGITA KURNIAWATI,Banjarnegara,12|09|2004,Perempuan,Islam,SLTA/Sederajat,Pelajar/Mahasiwa,,Belum Kawin,Anak,WNI,,,JUNAEDI,DWI WINARNI,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060510100013,3304060205800004,SUWARNO,Banjarnegara,02|05|1980,Laki-laki,Islam,SLTA/Sederajat,Karyawan Swasta,B,Kawin,Kepala Keluarga,WNI,,,MARTAWI,JASIKEM,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060510100013,3304065208830004,TUTI HARYANI,Banjarnegara,12|08|1983,Perempuan,Islam,SLTA/Sederajat,Mengurus Rumah Tangga,,Kawin,Istri,WNI,,,SUBUR,CHASANAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060510100013,3304061611080004,DHIMAS SURYA PRAKOSO,Banjarnegara,16|11|2008,Laki-laki,Islam,SLTP/Sederajat,Pelajar/Mahasiwa,,Belum Kawin,Anak,WNI,,,SUWARNO,TUTI HARYANI,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060510100013,3304066904120002,KHALISA SHAFA NAFISHA,Banjarnegara,29|04|2012,Perempuan,Islam,Belum Tamat SD/Sederajat,Pelajar/Mahasiwa,,Belum Kawin,Anak,WNI,,,SUWARNO,TUTI HARYANI,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060601200003,3304060105740003,INDRA PRASETYA,Banjarnegara,01|05|1974,Laki-laki,Islam,SLTA/Sederajat,Wiraswasta,O,Kawin,Kepala Keluarga,WNI,,,IMAM SUWIRYO,SITI CHOTIJAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060601200003,3304066509740002,KHUSNUL KHOFIFAH,Banjarnegara,25|09|1974,Perempuan,Islam,SLTA/Sederajat,Karyawan Honorer,B,Kawin,Istri,WNI,,,KAMSID,SOEKINI,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060601200003,3304064501000002,FADHILA NIDA PRASETYA,Banjarnegara,05|01|2000,Perempuan,Islam,SLTA/Sederajat,Pelajar/Mahasiwa,O,Belum Kawin,Anak,WNI,,,INDRA PRASETYA,KHUSNUL KHOFIFAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060601200003,3304060706060002,ALVARO DIAS PRASETYA,Banjarnegara,07|06|2006,Laki-laki,Islam,SLTA/Sederajat,Pelajar/Mahasiwa,O,Belum Kawin,Anak,WNI,,,INDRA PRASETYA,KHUSNUL KHOFIFAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060601200003,3304061406140002,FARZANA DZAKI PRASETYA,Banjarnegara,14|06|2014,Laki-laki,Islam,Belum Tamat SD/Sederajat,Pelajar/Mahasiwa,,Belum Kawin,Anak,WNI,,,INDRA PRASETYA,KHUSNUL KHOFIFAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060609130003,3304062002770002,SUGIONO,Banjarnegara,20|02|1977,Laki-laki,Islam,SLTA/Sederajat,Buruh Harian Lepas,,Kawin,Kepala Keluarga,WNI,,,SUDIHARJO,KASANAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060609130003,3304066708760003,SITI NUR KHASANAH,Banjarnegara,27|08|1976,Perempuan,Islam,SLTP/Sederajat,Mengurus Rumah Tangga,,Kawin,Istri,WNI,,,KARYO DIKROMO,PARSINI,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060609130003,3304062608970001,AGUS SETIAWAN,Banjarnegara,26|08|1997,Laki-laki,Islam,SLTA/Sederajat,Buruh Harian Lepas,,Belum Kawin,Anak,WNI,,,SUGIONO,SITI NUR KHASANAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060609130003,3304064506040001,TIARA FITRIANI,Banjarnegara,05|06|2004,Perempuan,Islam,SLTA/Sederajat,Pelajar/Mahasiwa,,Belum Kawin,Anak,WNI,,,SUGIONO,SITI NUR KHASANAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060609130003,3304064507110003,ZULFA FITRIANA,Banjarnegara,05|07|2011,Perempuan,Islam,Belum Tamat SD/Sederajat,Pelajar/Mahasiwa,,Belum Kawin,Anak,WNI,,,SUGIONO,SITI NUR KHASANAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060706240002,3304062111950002,FAJAR PRASETYO,Banjarnegara,21|11|1995,Laki-laki,Islam,SLTA/Sederajat,Karyawan Swasta,,Kawin,Kepala Keluarga,WNI,,,RUSTAM,CHOTIJAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060706240002,3304064805980004,KHARISMA MAULIDA,Banjarnegara,08|05|1998,Perempuan,Islam,SLTA/Sederajat,Mengurus Rumah Tangga,,Kawin,Istri,WNI,,,JUMADI,SAODAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060706240002,3304064903240003,AZKADINA NAFEEZA PRASETYO,Banjarnegara,09|03|2024,Perempuan,Islam,Tidak/Belum Sekolah,Belum/Tidak Bekerja,,Belum Kawin,Anak,WNI,,,FAJAR PRASETYO,KHARISMA MAULIDA,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060710100004,3304062303530002,MARTAWI,Banjarnegara,23|03|1953,Laki-laki,Islam,Tidak/Belum Sekolah,Buruh Harian Lepas,,Kawin,Kepala Keluarga,WNI,,,SANREJA,WIKARTA,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060710100004,3304064107550085,JASIKEM,Banjarnegara,01|07|1955,Perempuan,Islam,Tidak/Belum Sekolah,Mengurus Rumah Tangga,,Kawin,Istri,WNI,,,RESATRUNO,KAMSINAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060710100004,3304061608900002,WARSITO,Banjarnegara,16|08|1990,Laki-laki,Islam,SLTA/Sederajat,Buruh Harian Lepas,,Belum Kawin,Anak,WNI,,,MARTAWI,JASIKEM,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060710100004,3304060410940002,GUNAWAN,Banjarnegara,04|10|1994,Laki-laki,Islam,SLTA/Sederajat,Karyawan Swasta,,Belum Kawin,Anak,WNI,,,MARTAWI,JASIKEM,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060710100006,3304061405620002,PURWANTO,Banjarnegara,14|05|1962,Laki-laki,Islam,SLTA/Sederajat,Wiraswasta,B,Kawin,Kepala Keluarga,WNI,,,SOEDARMAN,MOEDJINAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060710100006,3304065609650001,NURKHIKMAH,Cilacap,16|09|1965,Perempuan,Islam,SLTA/Sederajat,PNS,B,Kawin,Istri,WNI,,,MOCH NGIZUDIN,SITI ROCHMAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060710100006,3304060105930002,FAHMI NUR FAIZI,Banjarnegara,01|05|1993,Laki-laki,Islam,SLTA/Sederajat,Belum/Tidak Bekerja,B,Belum Kawin,Anak,WNI,,,PURWANTO,NURKHIKMAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060710100006,3304062102980001,FATHI NUR FAUZI,Banjarnegara,21|02|1998,Laki-laki,Islam,SLTA/Sederajat,Pelajar/Mahasiwa,B,Belum Kawin,Anak,WNI,,,PURWANTO,NURKHIKMAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060710100013,3304060706590001,JUMADI,Banjarnegara,07|06|1959,Laki-laki,Islam,SLTA/Sederajat,Buruh Harian Lepas,,Kawin,Kepala Keluarga,WNI,,,SURIPTO,KARTINI,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060710100013,3304064506640003,SAODAH,Banjarnegara,05|06|1964,Perempuan,Islam,Tamat SD/Sederajat,Mengurus Rumah Tangga,,Kawin,Istri,WNI,,,MUHAMAD YASIN,AMAT SUWITO,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060710100013,3304066406930001,KHAIRUNNISA,Banjarnegara,24|06|1993,Perempuan,Islam,SLTA/Sederajat,Karyawan Swasta,,Belum Kawin,Anak,WNI,,,JUMADI,SAODAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060710100014,3304061203710001,SUTOPO,Banjarnegara,12|03|1971,Laki-laki,Islam,Tamat SD/Sederajat,Wiraswasta,,Kawin,Kepala Keluarga,WNI,,,MARTAWI,JASIKEM,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060710100014,3304064811770001,SITI KHODIJAH,Banjarnegara,08|11|1977,Perempuan,Islam,Tamat SD/Sederajat,Mengurus Rumah Tangga,,Kawin,Istri,WNI,,,SUKRI,TUTUR,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060710100014,3304062106020002,BAGUS ARDIYANTO,Banjarnegara,21|06|2002,Laki-laki,Islam,SLTA/Sederajat,Karyawan Swasta,,Belum Kawin,Anak,WNI,,,SUTOPO,SITI KHODIJAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060710100014,3304060408100003,FAHRI FEBRIYANTO,Banjarnegara,04|08|2010,Laki-laki,Islam,Belum Tamat SD/Sederajat,Pelajar/Mahasiwa,,Belum Kawin,Anak,WNI,,,SUTOPO,SITI KHODIJAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060801190001,3304060805870003,ERIK SUSANTO,Banjarnegara,08|05|1987,Laki-laki,Islam,SLTA/Sederajat,Karyawan Swasta,B,Kawin,Kepala Keluarga,WNI,,,SARWONO WIDODO,TRI ROHANAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060801190001,3304065604920002,SEPTI WIDIYANTI,Purbalingga,16|04|1992,Perempuan,Islam,SLTA/Sederajat,Karyawan Swasta,A,Kawin,Istri,WNI,,,SABAR WIDODO,SUMARNI,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060801190001,3304065906200001,ALULA FARZANA AYUNINDYA,Banjarnegara,19|06|2020,Perempuan,Islam,Tidak/Belum Sekolah,Belum/Tidak Bekerja,,Belum Kawin,Anak,WNI,,,ERIK SUSANTO,SEPTI WIDIYANTI,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060801200007,3304062104840003,TRI SULARSO,Banjarnegara,21|04|1984,Laki-laki,Islam,SLTA/Sederajat,Wiraswasta,O,Kawin,Kepala Keluarga,WNI,,,CHOLIL,SUWARTI,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060801200007,3304066911870002,TRI RAHAYU NINGSIH,Banjarnegara,29|11|1987,Perempuan,Islam,SLTA/Sederajat,Mengurus Rumah Tangga,B,Kawin,Istri,WNI,,,MUGIARTO,SUTARMI,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060801200007,3304062206130001,FATHAN ATHALLAH SULARSO,Banjarnegara,22|06|2013,Laki-laki,Islam,Belum Tamat SD/Sederajat,Pelajar/Mahasiwa,O,Belum Kawin,Anak,WNI,,,TRI SULARSO,TRI RAHAYU NINGSIH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060801200007,3304060505200001,RAFAEYZA ARSENIO SULARSO,Banjarnegara,05|05|2020,Laki-laki,Islam,Tidak/Belum Sekolah,Belum/Tidak Bekerja,,Belum Kawin,Anak,WNI,,,TRI SULARSO,TRI RAHAYU NINGSIH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060809140003,3304060105820004,ACHMAD SOEGENG SANTOSO,Banjarnegara,01|05|1982,Laki-laki,Islam,SLTA/Sederajat,Karyawan Swasta,B,Kawin,Kepala Keluarga,WNI,,,SOEGIANTO,SRI HASTOETI,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060809140003,3304065608820001,NUR ROCHMAH,Banjarnegara,16|08|1982,Perempuan,Islam,SLTA/Sederajat,Mengurus Rumah Tangga,B,Kawin,Istri,WNI,,,SOEDARMAN,MOEDJINAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060809140003,3304066911060001,AMANDA PUTRI NURFATIKHA,Banjarnegara,29|11|2006,Perempuan,Islam,SLTP/Sederajat,Pelajar/Mahasiwa,B,Belum Kawin,Anak,WNI,,,ACHMAD SOEGENG SANTOSO,NUR ROCHMAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060809140003,3304060107120002,MUHAMMAD ADITYA PRATAMA,Banjarnegara,01|07|2012,Laki-laki,Islam,Belum Tamat SD/Sederajat,Pelajar/Mahasiwa,B,Belum Kawin,Anak,WNI,,,ACHMAD SOEGENG SANTOSO,NUR ROCHMAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060810100017,3304062005470001,SOEGIANTO,Banjarnegara,20|05|1947,Laki-laki,Islam,Tamat SD/Sederajat,Buruh Harian Lepas,,Kawin,Kepala Keluarga,WNI,,,SOEKARTO,SUTIYAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060810100017,3304065507560002,SRI HASTOETI,Banjarnegara,15|07|1956,Perempuan,Islam,Tamat SD/Sederajat,Mengurus Rumah Tangga,,Kawin,Istri,WNI,,,SOEMARDI,SUPATMI,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060810100017,3304062208880004,EKO BUDI SANTOSO,Banjarnegara,22|08|1988,Laki-laki,Islam,SLTA/Sederajat,Buruh Harian Lepas,,Belum Kawin,Anak,WNI,,,SOEGIANTO,SRI HASTOETI,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060810100017,3304062208880005,TRI BUDI SANTOSO,Banjarnegara,22|08|1988,Laki-laki,Islam,SLTA/Sederajat,Buruh Harian Lepas,,Belum Kawin,Anak,WNI,,,SOEGIANTO,SRI HASTOETI,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060810100018,3304061803730001,KUSWANTO,Banjarnegara,18|03|1973,Laki-laki,Islam,SLTP/Sederajat,Buruh Harian Lepas,,Kawin,Kepala Keluarga,WNI,,,MARTAWI,JASIKEM,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060810100018,3304064303780001,SITI KHIKMAH,Banjarnegara,03|03|1978,Perempuan,Islam,SLTP/Sederajat,Mengurus Rumah Tangga,,Kawin,Istri,WNI,,,KARYO DIKROMO,PARSINI,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060810100018,3304065608970001,IRMA SURYANI,Banjarnegara,16|08|1997,Perempuan,Islam,SLTA/Sederajat,Karyawan Swasta,,Belum Kawin,Anak,WNI,,,KUSWANTO,SITI KHIKMAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060810100018,3304061706050002,KIKI FEBRIANTO,Banjarnegara,17|06|2005,Laki-laki,Islam,SLTA/Sederajat,Belum/Tidak Bekerja,,Belum Kawin,Anak,WNI,,,KUSWANTO,SITI KHIKMAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060810100018,3304061201170001,NIZAM PRATAMA,Banjarnegara,12|01|2017,Laki-laki,Islam,Tidak/Belum Sekolah,Belum/Tidak Bekerja,,Belum Kawin,Anak,WNI,,,KUSWANTO,SITI KHIKMAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060810100020,3304061103770003,KUSWANDI,Banjarnegara,11|03|1977,Laki-laki,Islam,SLTA/Sederajat,Karyawan Swasta,,Kawin,Kepala Keluarga,WNI,,,MARTAWI,JASIKEM,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060810100020,3304064506820005,SUGIYARTI,Banjarnegara,05|06|1982,Perempuan,Islam,SLTA/Sederajat,Mengurus Rumah Tangga,,Kawin,Istri,WNI,,,SURIPTO,KARTINI,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060810100020,3304066005040003,AISYAH PUTRI NUR RAMADHANI,Banjarnegara,20|05|2004,Perempuan,Islam,SLTA/Sederajat,Pelajar/Mahasiwa,,Belum Kawin,Anak,WNI,,,KUSWANDI,SUGIYARTI,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060810100020,3304061907080001,KURNIAWAN FEBRIANTO,Banjarnegara,19|07|2008,Laki-laki,Islam,SLTP/Sederajat,Pelajar/Mahasiwa,,Belum Kawin,Anak,WNI,,,KUSWANDI,SUGIYARTI,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060810100020,3304066601170001,ALYA NUR AZIZAH,Banjarnegara,26|01|2017,Perempuan,Islam,Tidak/Belum Sekolah,Belum/Tidak Bekerja,,Belum Kawin,Anak,WNI,,,KUSWANDI,SUGIYARTI,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060810100022,3304062010720001,KUSWORO,Banjarnegara,20|10|1972,Laki-laki,Islam,Tamat SD/Sederajat,Buruh Harian Lepas,,Kawin,Kepala Keluarga,WNI,,,MARTAWI,JASIKEM,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060810100022,3304064506790010,SITI ROFINGAH,Banjarnegara,05|06|1979,Perempuan,Islam,Tamat SD/Sederajat,Mengurus Rumah Tangga,,Kawin,Istri,WNI,,,DJASWADI,TASMIYATI,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060810100022,3304061502010002,EKO CAHYONO,Banjarnegara,15|02|2001,Laki-laki,Islam,SLTA/Sederajat,Buruh Harian Lepas,,Belum Kawin,Anak,WNI,,,KUSWORO,SITI ROFINGAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060810100022,3304060601050001,TRIO PRASETYO,Banjarnegara,06|01|2005,Laki-laki,Islam,SLTA/Sederajat,Buruh Harian Lepas,,Belum Kawin,Anak,WNI,,,KUSWORO,SITI ROFINGAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060810100022,3304061405100001,CATUR SAPUTRO,Banjarnegara,14|05|2010,Laki-laki,Islam,Belum Tamat SD/Sederajat,Pelajar/Mahasiwa,,Belum Kawin,Anak,WNI,,,KUSWORO,SITI ROFINGAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060901110065,3304061005720003,BAMBANG SASTRADIHADI,Banjarnegara,10|05|1972,Laki-laki,Islam,SLTA/Sederajat,Karyawan Swasta,,Kawin,Kepala Keluarga,WNI,,,SASTRADIWIRYA,SUTINAH,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060901110065,3304064506760008,DWI ENDAH PRAMUDIANTI,Banjarnegara,05|06|1976,Perempuan,Islam,SLTA/Sederajat,Mengurus Rumah Tangga,,Kawin,Istri,WNI,,,SURIPTO,KARTINI,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,
,3304060901110065,3304066509040001,DZAKIYAH SALWA AZZAHRAH,Banjarnegara,25|09|2004,Perempuan,Islam,SLTA/Sederajat,Pelajar/Mahasiwa,,Belum Kawin,Anak,WNI,,,BAMBANG SASTRADIHADI,DWI ENDAH PRAMUDIANTI,Kutabanjarnegara,004,003,Kutabanjarnegara,Banjarnegara,Banjarnegara,Jawa Tengah,,,,,,,`;

export function getSampleWargaRT0403List() {
  const lines = rawCsv.trim().split('\n');
  const headers = lines[0].split(',').map(h => h.trim());
  const list = [];

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const cols = line.split(',');

    const getValue = (idx) => (cols[idx] || '').trim();

    let rawBirthDate = getValue(5);
    let birthDate = rawBirthDate;
    if (rawBirthDate.includes('|')) {
      const parts = rawBirthDate.split('|');
      if (parts.length === 3) {
        birthDate = `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
      }
    } else if (rawBirthDate.includes('/')) {
      const parts = rawBirthDate.split('/');
      if (parts.length === 3) {
        birthDate = `${parts[2]}-${parts[0].padStart(2, '0')}-${parts[1].padStart(2, '0')}`;
      }
    }

    const nik = getValue(2);
    const kk = getValue(1);
    const nama = getValue(3);

    list.push({
      ID_WARGA: `W-RT0403-${String(i).padStart(3, '0')}`,
      NOMOR_KK: kk,
      NIK: nik,
      NAMA_LENGKAP: nama,
      TEMPAT_LAHIR: getValue(4),
      TANGGAL_LAHIR: birthDate,
      JENIS_KELAMIN: getValue(6) || 'Laki-laki',
      AGAMA: getValue(7) || 'Islam',
      PENDIDIKAN: getValue(8),
      PEKERJAAN: getValue(9),
      GOLONGAN_DARAH: getValue(10),
      STATUS_PERKAWINAN: getValue(11),
      HUBUNGAN_KELUARGA: getValue(12) || 'Kepala Keluarga',
      KEWARGANEGARAAN: getValue(13) || 'WNI',
      NOMOR_PASPOR: getValue(14),
      NOMOR_KITAS_KITAP: getValue(15),
      NAMA_AYAH: getValue(16),
      NAMA_IBU: getValue(17),
      ALAMAT: getValue(18) || 'Kutabanjarnegara',
      RT: getValue(19) || '004',
      RW: getValue(20) || '003',
      DESA_KELURAHAN: getValue(21) || 'Kutabanjarnegara',
      KECAMATAN: getValue(22) || 'Banjarnegara',
      KABUPATEN_KOTA: getValue(23) || 'Banjarnegara',
      PROVINSI: getValue(24) || 'Jawa Tengah',
      HP_WHATSAPP: getValue(25),
      STATUS_RUMAH: getValue(26) || 'Milik sendiri',
      KETERANGAN: getValue(27),
      BPJS: getValue(28),
      BANTUAN_SOSIAL: getValue(29),
      KENDARAAN: getValue(30),
      STATUS_WARGA: 'Aktif'
    });
  }

  return list;
}
