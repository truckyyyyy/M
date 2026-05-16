const { Client, GatewayIntentBits, ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle, StringSelectMenuBuilder } = require('discord.js');
const { Client: SelfClient } = require('discord.js-selfbot-v13');
const fs = require('fs');
require('dotenv').config();

const client = new Client({ 
    intents: [
        GatewayIntentBits.Guilds, 
        GatewayIntentBits.GuildMessages, 
        GatewayIntentBits.MessageContent
    ] 
});

const DB_PATH = './db.json';
const aktifHesaplar = new Map();

const loadDB = () => {
    if (!fs.existsSync(DB_PATH)) {
        fs.writeFileSync(DB_PATH, JSON.stringify({ hesaplar: [] }, null, 2));
        return { hesaplar: [] };
    }
    try {
        const data = fs.readFileSync(DB_PATH, 'utf8');
        if (!data || data.trim() === "") return { hesaplar: [] };
        const parsed = JSON.parse(data);
        return (parsed && parsed.hesaplar) ? parsed : { hesaplar: [] };
    } catch (e) {
        fs.writeFileSync(DB_PATH, JSON.stringify({ hesaplar: [] }, null, 2));
        return { hesaplar: [] };
    }
};

const saveDB = (data) => {
    fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
};

async function seseSok(token, guildId, channelId, interaction = null) {
    // patchVoiceConnections özelliğini kapattık, paketleri eklediğimiz için artık saf ses motorunu kullanacak
    const self = new SelfClient({ 
        checkUpdate: false
    });
    let cevaplandi = false;

    self.on('ready', async () => {
        try {
            // En sade haliyle ses kanalına giriş yapıyoruz
            await self.voice.joinChannel(channelId, {
                selfMute: false,   
                selfDeaf: false,   
                video: false
            });

            const userId = self.user.id;
            const userTag = self.user.tag;

            aktifHesaplar.set(userId, { self: self, tag: userTag, token: token });

            const db = loadDB();
            const varMi = db.hesaplar.some(h => h.token === token);
            if (!varMi) {
                db.hesaplar.push({ token, guildId, channelId });
                saveDB(db);
            }

            console.log(`✅ [SES BAĞLANDI] ${userTag} kanala oturdu.`);

            if (interaction && !cevaplandi) {
                await interaction.editReply({ content: `✅ **${userTag}** başarıyla sese sokuldu!` });
                cevaplandi = true;
            }

            self.on('voiceStateUpdate', (oldState, newState) => {
                if (oldState.channelId && !newState.channelId) {
                    console.log(` [AYRILDI] ${userTag} sesten çıktı.`);
                    aktifHesaplar.delete(userId);
                    self.destroy();
                }
            });

        } catch (err) {
            console.log(` Ses bağlantı hatası: ${err.message}`);
            if (interaction && !cevaplandi) {
                await interaction.editReply({ content: ` Ses bağlantısı kurulamadı: ${err.message}` });
                cevaplandi = true;
            }
            self.destroy();
        }
    });

    self.login(token).catch(() => {
        if (interaction && !cevaplandi) {
            interaction.editReply({ content: ` Geçersiz token!` });
            cevaplandi = true;
        }
    });
}

client.once('ready', () => {
    console.log(`🤖 [ANA BOT] ${client.user.tag} aktif ve dinlemede.`);
    const db = loadDB();
    if (db && db.hesaplar && db.hesaplar.length > 0) {
        db.hesaplar.forEach((h, index) => {
            setTimeout(() => {
                seseSok(h.token, h.guildId, h.channelId);
            }, index * 4000);
        });
    }
});

client.on('messageCreate', async (m) => {
    if (m.author.bot || !m.content.startsWith('.ses-yonetim')) return;
    try {
        const row1 = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId('db_hesap_ekle').setLabel('Hesap Ekle (Sese Sok)').setStyle(ButtonStyle.Success),
            new ButtonBuilder().setCustomId('db_liste_cikar').setLabel('Sesten Çıkar & Sil').setStyle(ButtonStyle.Danger)
        );
        const row2 = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId('db_liste_mute').setLabel('Sustur ').setStyle(ButtonStyle.Primary),
            new ButtonBuilder().setCustomId('db_liste_unmute').setLabel('Sustur Aç').setStyle(ButtonStyle.Secondary)
        );
        const row3 = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId('db_liste_deaf').setLabel('Sağırlaştır ').setStyle(ButtonStyle.Primary),
            new ButtonBuilder().setCustomId('db_liste_undeaf').setLabel('Sağırlaştır Aç').setStyle(ButtonStyle.Secondary)
        );

        const dbVerisi = loadDB();
        const toplamKayitli = (dbVerisi && dbVerisi.hesaplar) ? dbVerisi.hesaplar.length : 0;

        await m.reply({ 
            content: `*GELİŞMİŞ SES AFK SİSTEMİ**\nSeste Aktif: **${aktifHesaplar.size}**`, 
            components: [row1, row2, row3]
        });
    } catch (e) { console.log(e.message); }
});

// Buton Etkileşimleri
client.on('interactionCreate', async (i) => {
    if (!i.isButton()) return;
    if (i.customId === 'db_hesap_ekle') {
        const modal = new ModalBuilder().setCustomId('modal_db_ekle').setTitle('Yeni Hesap Ekle');
        modal.addComponents(
            new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('t').setLabel("Hesap Tokeni").setStyle(TextInputStyle.Short)),
            new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('s').setLabel("Sunucu ID").setStyle(TextInputStyle.Short)),
            new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('k').setLabel("Ses Kanal ID").setStyle(TextInputStyle.Short))
        );
        return await i.showModal(modal);
    }
    if (aktifHesaplar.size === 0) return await i.reply({ content: " Seste aktif hesap yok!", ephemeral: true });
    
    const seçenekler = [];
    aktifHesaplar.forEach((veri, userId) => { seçenekler.push({ label: veri.tag, value: `${i.customId}_${userId}` }); });
    const menu = new StringSelectMenuBuilder().setCustomId('db_secim_menusu').setPlaceholder('Hesap seçin...').addOptions(seçenekler);
    await i.reply({ content: " Hesap seçin:", components: [new ActionRowBuilder().addComponents(menu)], ephemeral: true });
});

// Menü İşlemleri
client.on('interactionCreate', async (i) => {
    if (!i.isStringSelectMenu() || i.customId !== 'db_secim_menusu') return;
    const secilenVeri = i.values[0];
    const parcalar = secilenVeri.split('_');
    const userId = parcalar.pop();
    const eylem = parcalar.join('_');
    const hedefHesap = aktifHesaplar.get(userId);
    if (!hedefHesap) return await i.reply({ content: "❌ Hesap aktif değil!", ephemeral: true });
    const voice = hedefHesap.self.voice;
    try {
        if (eylem === 'db_liste_cikar') {
            await voice.disconnect();
            const db = loadDB();
            db.hesaplar = db.hesaplar.filter(h => h.token !== hedefHesap.token);
            saveDB(db);
            hedefHesap.self.destroy();
            aktifHesaplar.delete(userId);
            await i.update({ content: ` **${hedefHesap.tag}** silindi.`, components: [] });
        } else if (eylem === 'db_liste_mute') { await voice.setSelfMute(true); await i.update({ content: ` Mute kapandı.`, components: [] }); }
        else if (eylem === 'db_liste_unmute') { await voice.setSelfMute(false); await i.update({ content: ` Mute açıldı.`, components: [] }); }
        else if (eylem === 'db_liste_deaf') { await voice.setSelfDeaf(true); await i.update({ content: ` Kulaklık kapandı`, components: [] }); }
        else if (eylem === 'db_liste_undeaf') { await voice.setSelfDeaf(false); await i.update({ content: ` Kulaklık açıldı.`, components: [] }); }
    } catch (err) { await i.update({ content: ` Hata: ${err.message}`, components: [] }); }
});

client.on('interactionCreate', async (i) => {
    if (!i.isModalSubmit() || i.customId !== 'modal_db_ekle') return;
    const t = i.fields.getTextInputValue('t');
    const s = i.fields.getTextInputValue('s');
    const k = i.fields.getTextInputValue('k');
    await i.deferReply({ ephemeral: true });
    seseSok(t, s, k, i);
});

client.login(process.env.TOKEN);