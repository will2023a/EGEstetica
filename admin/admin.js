(() => {
    'use strict';
    const $ = (id) => document.getElementById(id);
    const cfg = window.EG_CONFIG;
    const telas = ['telaLogin', 'telaNovaSenha', 'telaAlbuns', 'telaAlbum'];
    const mostrar = (tela) => {
        telas.forEach(t => { $(t).hidden = t !== tela; });
        $('topo').hidden = tela === 'telaLogin' || tela === 'telaNovaSenha';
    };
    let relogio;
    const avisar = (texto, erro = false, fixo = false) => {
        clearTimeout(relogio);
        $('aviso').textContent = texto;
        $('aviso').classList.toggle('erro', erro);
        $('aviso').hidden = false;
        if (!fixo) relogio = setTimeout(() => { $('aviso').hidden = true; }, erro ? 9000 : 4000);
    };

    if (!cfg.supabaseUrl || !cfg.supabaseKey) {
        avisar('O painel ainda não foi ligado ao Supabase. Preencha o arquivo config.js.', true, true);
        return;
    }
    const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey);
    const bucket = sb.storage.from('galeria');
    let albuns = [], fotos = [], atual = null, ocupado = false, recuperando = false;

    const ok = ({ data, error }) => { if (error) throw error; return data; };
    // Trava cliques repetidos e mostra o erro, se houver.
    const executar = async (tarefa, erroPadrao) => {
        if (ocupado) return;
        ocupado = true;
        document.body.setAttribute('aria-busy', 'true');
        try { await tarefa(); }
        catch (e) { console.error(e); avisar(`${erroPadrao} ${e.message || ''}`.trim(), true); }
        finally { ocupado = false; document.body.removeAttribute('aria-busy'); }
    };
    window.addEventListener('beforeunload', (e) => { if (ocupado) e.preventDefault(); });

    const url = (caminho) => bucket.getPublicUrl(caminho).data.publicUrl;
    const criar = (tag, classe, texto) => {
        const e = document.createElement(tag);
        if (classe) e.className = classe;
        if (texto) e.textContent = texto;
        if (tag === 'button') e.type = 'button';
        return e;
    };
    const fotosDe = (id) => fotos.filter(f => f.album_id === id);

    // ---------- Dados ----------
    const carregar = async () => {
        albuns = ok(await sb.from('albuns').select('*').order('ordem').order('criado_em'));
        fotos = [];
        for (let i = 0; ; i += 1000) {
            const parte = ok(await sb.from('fotos').select('*').order('criado_em').order('id').range(i, i + 999));
            fotos.push(...parte);
            if (parte.length < 1000) break;
        }
    };
    const atualizar = async () => { await carregar(); atual ? desenharAlbum() : desenharAlbuns(); };

    // ---------- Lista de álbuns ----------
    const desenharAlbuns = () => {
        atual = null;
        mostrar('telaAlbuns');
        $('importar').hidden = albuns.length > 0;
        const itens = albuns.map((al, i) => {
            const li = criar('li'), abrir = criar('button', 'abrir'), lista = fotosDe(al.id);
            const capa = lista.find(f => f.id === al.capa_id) || lista[0];
            const img = criar(capa ? 'img' : 'span', 'semcapa');
            if (capa) { img.src = url(capa.miniatura); img.alt = ''; }
            const txt = criar('span', '', al.nome);
            txt.append(criar('small', '', `${lista.length} ${lista.length === 1 ? 'foto' : 'fotos'}${al.publicado ? '' : ' · oculto'}`));
            abrir.append(img, txt);
            abrir.addEventListener('click', () => { if (!ocupado) { atual = al.id; desenharAlbum(true); } });
            li.append(abrir);
            [['↑', -1, 'Subir'], ['↓', 1, 'Descer']].forEach(([seta, d, nome]) => {
                const b = criar('button', 'mover', seta);
                b.setAttribute('aria-label', `${nome} ${al.nome}`);
                b.disabled = !albuns[i + d];
                b.addEventListener('click', () => executar(() => mover(i, i + d), 'Não foi possível mudar a ordem.'));
                li.append(b);
            });
            return li;
        });
        $('listaAlbuns').replaceChildren(...(itens.length ? itens : [criar('p', 'vazio', 'Nenhum álbum ainda.')]));
    };
    const mover = async (de, para) => {
        const nova = [...albuns];
        nova.splice(para, 0, nova.splice(de, 1)[0]);
        for (const [i, al] of nova.entries()) {
            if (al.ordem !== i) ok(await sb.from('albuns').update({ ordem: i }).eq('id', al.id));
        }
        await atualizar();
    };
    const criarAlbum = async (nome) => ok(await sb.from('albuns')
        .insert({ nome, ordem: Math.max(-1, ...albuns.map(a => a.ordem)) + 1 }).select().single());

    $('novoAlbum').addEventListener('submit', (e) => {
        e.preventDefault();
        const nome = $('nomeNovo').value.trim();
        if (!nome) return;
        executar(async () => {
            const al = await criarAlbum(nome);
            $('nomeNovo').value = '';
            await carregar();
            atual = al.id;
            desenharAlbum(true);
            avisar('Álbum criado. Agora adicione as fotos.');
        }, 'Não foi possível criar o álbum.');
    });

    // ---------- Um álbum ----------
    const desenharAlbum = (preencher = false) => {
        const al = albuns.find(a => a.id === atual);
        if (!al) return desenharAlbuns();
        mostrar('telaAlbum');
        if (preencher) {
            $('albumNome').value = al.nome;
            $('albumDescricao').value = al.descricao || '';
            $('albumPublicado').checked = al.publicado;
            window.scrollTo(0, 0);
        }
        const lista = fotosDe(al.id);
        const capaId = (lista.find(f => f.id === al.capa_id) || lista[0])?.id;
        $('listaFotos').replaceChildren(...lista.map((f, i) => {
            const li = criar('li'), img = criar('img'), acoes = criar('div');
            img.src = url(f.miniatura); img.alt = `Foto ${i + 1}`; img.loading = 'lazy';
            const capa = criar('button', '', f.id === capaId ? '★ Capa' : 'Usar de capa');
            capa.disabled = f.id === capaId;
            capa.addEventListener('click', () => executar(async () => {
                ok(await sb.from('albuns').update({ capa_id: f.id }).eq('id', al.id));
                await atualizar();
            }, 'Não foi possível trocar a capa.'));
            const rem = criar('button', 'remover', 'Remover');
            rem.setAttribute('aria-label', `Remover foto ${i + 1}`);
            rem.addEventListener('click', () => {
                if (!ocupado && confirm('Remover esta foto? Não dá para desfazer.')) executar(async () => {
                    await apagarArquivos([f]);
                    ok(await sb.from('fotos').delete().eq('id', f.id));
                    await atualizar();
                    avisar('Foto removida.');
                }, 'Não foi possível remover a foto.');
            });
            acoes.append(capa, rem);
            li.append(img, acoes);
            return li;
        }));
    };
    const apagarArquivos = async (lista) => {
        const nomes = lista.flatMap(f => [f.caminho, f.miniatura]);
        for (let i = 0; i < nomes.length; i += 100) ok(await bucket.remove(nomes.slice(i, i + 100)));
    };

    $('voltar').addEventListener('click', () => { if (!ocupado) desenharAlbuns(); });
    $('editarAlbum').addEventListener('submit', (e) => {
        e.preventDefault();
        executar(async () => {
            ok(await sb.from('albuns').update({
                nome: $('albumNome').value.trim(),
                descricao: $('albumDescricao').value.trim() || null,
                publicado: $('albumPublicado').checked
            }).eq('id', atual));
            await atualizar();
            avisar('Álbum salvo.');
        }, 'Não foi possível salvar.');
    });
    $('apagarAlbum').addEventListener('click', () => {
        const al = albuns.find(a => a.id === atual), lista = fotosDe(atual);
        if (ocupado || !confirm(`Apagar "${al.nome}" e ${lista.length} foto(s)? Não dá para desfazer.`)) return;
        executar(async () => {
            await apagarArquivos(lista);
            ok(await sb.from('albuns').delete().eq('id', al.id));
            atual = null;
            await atualizar();
            avisar('Álbum apagado.');
        }, 'Não foi possível apagar o álbum.');
    });

    // ---------- Envio ----------
    // Redesenhar em canvas reduz o tamanho e descarta dados ocultos da foto (local, aparelho).
    const reduzir = (imagem, lado, qualidade) => new Promise((certo, falha) => {
        const e = Math.min(1, lado / Math.max(imagem.naturalWidth, imagem.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(imagem.naturalWidth * e));
        c.height = Math.max(1, Math.round(imagem.naturalHeight * e));
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(imagem, 0, 0, c.width, c.height);
        c.toBlob(b => b ? certo(b) : falha(new Error('imagem inválida')), 'image/jpeg', qualidade);
    });
    const abrirImagem = async (arquivo) => {
        const endereco = URL.createObjectURL(arquivo);
        try {
            const img = new Image();
            img.src = endereco;
            await img.decode();
            return img;
        } finally { URL.revokeObjectURL(endereco); }
    };
    const enviarUma = async (arquivo, albumId) => {
        const img = await abrirImagem(arquivo);
        const id = crypto.randomUUID();
        const f = { id, album_id: albumId, caminho: `${albumId}/${id}.jpg`, miniatura: `${albumId}/${id}_p.jpg` };
        const opcoes = { contentType: 'image/jpeg', cacheControl: '31536000' };
        try {
            ok(await bucket.upload(f.caminho, await reduzir(img, 1600, 0.82), opcoes));
            ok(await bucket.upload(f.miniatura, await reduzir(img, 640, 0.78), opcoes));
            ok(await sb.from('fotos').insert(f));
        } catch (e) {
            await bucket.remove([f.caminho, f.miniatura]);
            throw e;
        }
    };
    const enviarVarias = async (itens, albumId, obter) => {
        const falhas = [];
        for (const [i, item] of itens.entries()) {
            avisar(`Enviando ${i + 1} de ${itens.length}. Não feche esta página.`, false, true);
            try { await enviarUma(await obter(item), albumId); }
            catch (e) { console.error(e); falhas.push(item.name || item); }
        }
        await atualizar();
        if (falhas.length) avisar(`${itens.length - falhas.length} enviada(s). Falharam: ${falhas.join(', ')}`, true, true);
        else avisar(`${itens.length} foto(s) no ar.`);
    };
    $('arquivos').addEventListener('change', (e) => {
        const lista = [...e.target.files];
        e.target.value = '';
        if (lista.length) executar(() => enviarVarias(lista, atual, f => f), 'O envio parou.');
    });
    $('btnImportar').addEventListener('click', () => executar(async () => {
        const al = await criarAlbum('Trabalhos');
        await enviarVarias(window.EG_FOTOS_INICIAIS, al.id, async (caminho) => {
            const r = await fetch(`../${caminho}`);
            if (!r.ok) throw new Error(`${caminho}: ${r.status}`);
            return r.blob();
        });
    }, 'A importação parou.'));

    // ---------- WhatsApp ----------
    $('formWhats').addEventListener('submit', (e) => {
        e.preventDefault();
        let n = $('whats').value.replace(/\D/g, '').replace(/^0+/, '');
        if (n.length <= 11) n = `55${n}`;
        if (!/^55[1-9]\d{9,10}$/.test(n)) return avisar('Número inválido. Use DDD + número, como (51) 99999-9999.', true);
        executar(async () => {
            const linhas = ok(await sb.from('config').update({ whatsapp: n }).eq('id', 1).select());
            if (!linhas.length) throw new Error('Sem permissão.');
            mostrarWhats(n);
            avisar('WhatsApp atualizado no site.');
        }, 'Não foi possível salvar o número.');
    });
    const mostrarWhats = (n) => { $('whats').value = `(${n.slice(2, 4)}) ${n.slice(4, -4)}-${n.slice(-4)}`; };

    // ---------- Acesso ----------
    const entrar = async () => {
        if (!ok(await sb.rpc('sou_admin'))) {
            await sb.auth.signOut();
            mostrar('telaLogin');
            return avisar('Este usuário não tem acesso ao painel.', true);
        }
        mostrarWhats(ok(await sb.from('config').select('whatsapp').eq('id', 1).single()).whatsapp);
        await carregar();
        desenharAlbuns();
    };
    $('telaLogin').addEventListener('submit', (e) => {
        e.preventDefault();
        executar(async () => {
            const { error } = await sb.auth.signInWithPassword({ email: $('email').value.trim(), password: $('senha').value });
            $('senha').value = '';
            if (error) {
                if (error.status === 400) throw new Error('E-mail ou senha incorretos.');
                throw error;
            }
            await entrar();
        }, 'Não foi possível entrar.');
    });
    $('esqueci').addEventListener('click', () => {
        const email = $('email').value.trim();
        if (!email) return avisar('Digite seu e-mail primeiro.', true);
        executar(async () => {
            ok(await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }));
            avisar('Se o e-mail estiver cadastrado, você vai receber um link para criar outra senha.', false, true);
        }, 'Não foi possível enviar o e-mail.');
    });
    $('telaNovaSenha').addEventListener('submit', (e) => {
        e.preventDefault();
        executar(async () => {
            ok(await sb.auth.updateUser({ password: $('novaSenha').value }));
            $('novaSenha').value = '';
            recuperando = false;
            await entrar();
            avisar('Senha alterada.');
        }, 'Não foi possível trocar a senha.');
    });
    $('trocarSenha').addEventListener('click', () => { if (!ocupado) mostrar('telaNovaSenha'); });
    $('cancelarSenha').addEventListener('click', () => executar(async () => {
        $('novaSenha').value = '';
        recuperando = false;
        await entrar();
    }, 'Não foi possível voltar.'));
    $('sair').addEventListener('click', () => executar(async () => {
        await sb.auth.signOut();
        atual = null;
        mostrar('telaLogin');
    }, 'Não foi possível sair.'));

    sb.auth.onAuthStateChange((evento) => {
        if (evento === 'PASSWORD_RECOVERY') { recuperando = true; mostrar('telaNovaSenha'); }
        if (evento === 'SIGNED_OUT') { atual = null; mostrar('telaLogin'); }
    });
    executar(async () => {
        const { data } = await sb.auth.getSession();
        if (recuperando) return;
        if (data.session) await entrar(); else mostrar('telaLogin');
    }, 'Não foi possível abrir o painel.').then(() => {
        if (telas.every(t => $(t).hidden)) mostrar('telaLogin');
    });
})();
