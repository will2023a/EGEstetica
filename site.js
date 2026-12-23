// Galeria por álbuns e WhatsApp configurável pelo admin.
(() => {
    const cfg = window.EG_CONFIG;
    const base = cfg.supabaseUrl.replace(/\/$/, '');
    let whatsapp = cfg.whatsapp;

    const ler = async (caminho) => {
        const r = await fetch(`${base}/rest/v1/${caminho}`, { headers: { apikey: cfg.supabaseKey } });
        if (!r.ok) throw new Error(`Supabase respondeu ${r.status}`);
        return r.json();
    };
    const urlFoto = (caminho) => `${base}/storage/v1/object/public/galeria/${caminho}`;
    const el = (tag, classe, texto) => {
        const e = document.createElement(tag);
        if (classe) e.className = classe;
        if (texto) e.textContent = texto;
        return e;
    };

    // ---------- WhatsApp ----------
    const linkWhats = (msg) => `https://wa.me/${whatsapp}${msg ? `?text=${encodeURIComponent(msg)}` : ''}`;
    const formatar = (n) => {
        const d = n.slice(2), num = d.slice(2);
        return `(${d.slice(0, 2)}) ${num.length === 9 ? `${num[0]} ` : ''}${num.slice(-8, -4)}-${num.slice(-4)}`;
    };
    const aplicarWhats = () => {
        document.querySelectorAll('[data-whats-link]').forEach(a => { a.href = linkWhats(a.dataset.whatsLink); });
        document.querySelectorAll('[data-whats-tel]').forEach(a => { a.href = `tel:+${whatsapp}`; });
        document.querySelectorAll('[data-whats-texto]').forEach(e => { e.textContent = formatar(whatsapp); });
    };
    aplicarWhats();

    const form = document.getElementById('contatoForm');
    form.addEventListener('submit', (e) => {
        e.preventDefault();
        const v = (campo) => form.elements[campo].value.trim();
        const servico = form.elements.servico;
        const linhas = [
            'Olá! Vim pelo site e gostaria de um orçamento.', '',
            `*Nome:* ${v('nome')}`,
            `*Telefone:* ${v('telefone')}`,
            v('email') && `*E-mail:* ${v('email')}`,
            `*Serviço:* ${servico.options[servico.selectedIndex].text}`,
            `*Mensagem:* ${v('mensagem')}`
        ].filter((l, i) => l || i === 1);
        const url = linkWhats(linhas.join('\n'));
        window.open(url, '_blank', 'noopener');
        const aviso = document.getElementById('contatoAviso');
        aviso.textContent = 'Abrimos o WhatsApp com sua mensagem pronta. É só tocar em enviar. ';
        const a = el('a', '', 'Não abriu? Toque aqui.');
        a.href = url; a.target = '_blank'; a.rel = 'noopener';
        aviso.append(a);
    });

    // ---------- Galeria ----------
    const grade = document.getElementById('galeriaGrade');
    const topo = document.getElementById('galeriaTopo');

    const cartao = (foto, aoClicar, rotulo) => {
        const b = el('button', 'galeria-item');
        b.type = 'button';
        const img = el('img');
        img.src = urlFoto(foto.miniatura);
        img.dataset.full = urlFoto(foto.caminho);
        img.alt = rotulo;
        img.loading = 'lazy';
        b.append(img);
        b.addEventListener('click', () => aoClicar(b));
        return b;
    };

    const mostrarAlbuns = (albuns) => {
        topo.replaceChildren();
        grade.replaceChildren(...albuns.map(al => {
            const capa = al.fotos.find(f => f.id === al.capa_id) || al.fotos[0];
            const b = cartao(capa, () => mostrarFotos(al, albuns), al.nome);
            const leg = el('span', 'album-legenda');
            leg.append(el('strong', '', al.nome), el('span', '', `${al.fotos.length} ${al.fotos.length === 1 ? 'foto' : 'fotos'}`));
            b.append(leg);
            return b;
        }));
    };

    const mostrarFotos = (al, albuns) => {
        const voltar = el('button', 'btn btn-primary', '← Todos os álbuns');
        voltar.type = 'button';
        voltar.addEventListener('click', () => { mostrarAlbuns(albuns); irParaGaleria(); });
        topo.replaceChildren(voltar, el('h3', '', al.nome));
        if (al.descricao) topo.append(el('p', '', al.descricao));
        grade.replaceChildren(...al.fotos.map((f, i) => cartao(f, window.openModal, `${al.nome}, foto ${i + 1}`)));
        irParaGaleria();
    };
    const irParaGaleria = () => window.scrollTo({ top: document.getElementById('galeria').offsetTop - 60, behavior: 'smooth' });

    if (!base || !cfg.supabaseKey) return;

    ler('config?select=whatsapp&id=eq.1').then(([c]) => {
        if (c && /^55\d{10,11}$/.test(c.whatsapp)) { whatsapp = c.whatsapp; aplicarWhats(); }
    }).catch(e => console.warn('WhatsApp padrão em uso:', e.message));

    // O Supabase devolve no máximo 1000 linhas por vez.
    const lerFotos = async () => {
        const todas = [];
        for (let i = 0; ; i += 1000) {
            const parte = await ler(`fotos?select=id,album_id,caminho,miniatura&order=criado_em,id&limit=1000&offset=${i}`);
            todas.push(...parte);
            if (parte.length < 1000) return todas;
        }
    };
    Promise.all([ler('albuns?select=id,nome,descricao,capa_id&publicado=is.true&order=ordem,criado_em'), lerFotos()])
        .then(([albuns, fotos]) => {
            albuns.forEach(a => { a.fotos = fotos.filter(f => f.album_id === a.id); });
            const comFotos = albuns.filter(a => a.fotos.length);
            if (comFotos.length) mostrarAlbuns(comFotos);
        })
        .catch(e => console.warn('Galeria fixa em uso:', e.message));
})();
