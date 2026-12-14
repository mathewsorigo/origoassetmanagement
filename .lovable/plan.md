# Análise geral e melhorias recomendadas

Analisei todas as telas (computador e celular), os dados reais e as verificações de segurança. Abaixo está o que encontrei e o que recomendo fazer, em ordem de prioridade. Você pode aprovar tudo ou me dizer quais etapas tirar.

## O que encontrei

Dados de hoje: 1.164 equipamentos, 492 colaboradores, 515 vínculos ativos, nenhum termo, nenhum contrato e nenhum inventário realizado.

Pontos de atenção nos dados:
- 47 vínculos ativos estão com colaboradores inativos (equipamento ainda não devolvido).
- 121 equipamentos em uso estão sem check-in há mais de 30 dias (ou nunca fizeram).
- 35 equipamentos em uso estão sem Bitdefender.
- 426 dos 492 colaboradores não têm área preenchida.
- Nenhum equipamento tem contrato; a tela mostra um único grupo "Sem número de contrato".

Pontos de atenção nas telas:
- O sistema não mostra nenhum desses alertas; é preciso procurar manualmente.
- Em Ativos não há filtro por Bitdefender, por check-in ou por localidade.
- Em Termos, a barra de busca aparece acima do título, fora do lugar.
- No celular, só Vínculos vira lista de cartões. Ativos, Pessoas, Termos, Contratos e Auditoria continuam como tabela que precisa arrastar para o lado.
- O Painel demora para abrir, porque baixa todos os equipamentos, colaboradores e vínculos para fazer as contas.
- A tela Integrar mostra tudo como "Não configurada" e "nunca sincronizado", embora 563 equipamentos já tenham check-in recebido pelo Hermes.
- Em Configurações ainda existe "Trocar senha", e existem telas de definir/redefinir senha, mas o acesso é só pela Microsoft.
- Existe um tema escuro pronto nas cores, mas sem botão para ativar.

Pontos de atenção de segurança:
- 9 funções internas do banco (liberar e-mail, alterar papéis, entre outras) podem ser chamadas sem login. Elas validam o papel internamente, mas o recomendado é fechar a porta.
- Qualquer usuário logado pode gravar qualquer registro no histórico de auditoria.
- 5 funções sem caminho de busca fixo (aviso de boas práticas).
- Não há testes automáticos para as regras de negócio.

## Etapa 1 — Correções e segurança (recomendado primeiro)

1. Corrigir a posição da busca em Termos.
2. Bloquear a chamada sem login das 9 funções internas e manter apenas para quem precisa.
3. Restringir a gravação na auditoria: cada usuário só registra ações em seu próprio nome.
4. Fixar o caminho de busca das 5 funções apontadas.
5. Remover "Trocar senha" de Configurações e as telas de senha para usuários comuns. O acesso do Hermes não muda.

## Etapa 2 — Alertas e filtros (maior ganho no dia a dia)

1. Novo bloco "Precisa de atenção" no Painel, com contadores clicáveis:
   - Equipamentos com colaborador inativo
   - Em uso sem check-in há mais de 30 dias
   - Em uso sem Bitdefender
   - Em uso sem localidade
   - Locações vencendo em 30/60/90 dias (quando houver contratos)
2. Cada contador abre a lista de Ativos já filtrada.
3. Novos filtros em Ativos: Bitdefender (com/sem), último check-in (7/30/90 dias, nunca), localidade e fornecedor.
4. Em Pessoas: filtro por situação e por "sem área", e indicação de quem está inativo com equipamento.

## Etapa 3 — Velocidade

1. Painel passa a pedir só os totais prontos ao banco, em vez de baixar todas as linhas.
2. Mesma abordagem para os contadores de Contratos e Termos.

## Etapa 4 — Celular

1. Ativos, Pessoas, Termos, Contratos e Auditoria ganham lista de cartões no celular, no mesmo padrão já usado em Vínculos.
2. Filtros de Ativos agrupados em um botão "Filtros" no celular, para não ocupar meia tela.
3. Campos de data da Auditoria no formato brasileiro.

## Etapa 5 — Visual e clareza

1. Tela Integrar: mostrar o estado real do Hermes (última atualização recebida, quantos equipamentos atualizados) e esconder os cartões de serviços que não são usados diretamente.
2. Contratos: estado vazio mais claro, com atalho para criar o primeiro contrato a partir dos equipamentos sem contrato.
3. Botão de tema claro/escuro no menu do usuário.
4. Linha da tabela de Ativos mais compacta (modelo e série em menos linhas) e coluna "Último check-in" com destaque em laranja/vermelho quando estiver atrasado.
5. Remover do Painel os textos que hoje são sempre zero ("0 termos assinados", "0 locações vencendo") enquanto esses recursos não tiverem dados.

## Etapa 6 — Garantia de qualidade

1. Testes automáticos para as regras principais: um equipamento só pode ter um vínculo ativo; devolução libera o equipamento; vínculo administrativo não gera termo; só e-mails @origoenergia.com.br liberados entram.

## O que não muda

- Nenhum dado é apagado, nenhum colaborador é reativado e nenhum termo é gerado.
- Nada de envio automático de termos nem criação automática de vínculos.
- A API do Hermes continua com os mesmos endereços e regras.

## Detalhes técnicos

- Etapa 1: migração com `REVOKE EXECUTE ... FROM anon, public` nas funções `allow_email_atomic`, `finalize_access_invite`, `set_access_roles_atomic`, `qa_asset_consistency`, `qa_audit_actor`, `handle_new_user` (e `authenticated` nas que são só de trigger); `has_role`/`is_manager`/`is_operator` continuam para `authenticated` porque as políticas RLS dependem delas. Política "Insert auditoria" passa a exigir `actor_id = auth.uid()` (conferir antes como `logAudit` e a conta Hermes preenchem o ator). `SET search_path = public` em `touch_updated_at` e nas funções `qa_*`.
- Etapa 2: filtros via search params validados na rota `/ativos` (links do Painel passam `?filtro=`); contadores do Painel por consultas `count: "exact", head: true`.
- Etapa 3: função SQL `SECURITY INVOKER` (respeita RLS) que devolve os agregados do Painel em uma chamada, substituindo os `fetchAll` de `painel.tsx`; mapa continua recebendo localidades agregadas.
- Etapa 4: reutilizar o padrão `hidden md:block` + cartões `md:hidden` de `vinculos.tsx`; extrair um componente comum de cartão de linha.
- Etapa 5: estado do Hermes lido de `hermes_operations` e `assets.intune_last_sync`; tema via classe `.dark` já existente em `src/styles.css`, preferência salva no navegador e aplicada após a hidratação.
- Etapa 6: Vitest para as regras em funções puras; regras de banco validadas com consultas em registros de teste criados e removidos pelo próprio teste.
- `src/integrations/supabase/types.ts` é gerado automaticamente; após as migrações, conferir se o typecheck continua limpo (a regeneração já quebrou 46 tipos uma vez).
