# Coach de IA gratuito

Este Worker é o intermediário entre o app estático no GitHub Pages e o Gemini. A chave Gemini só existe como segredo da Cloudflare; ela não vai para o JavaScript do app, o navegador ou o Git. Além do `/chat`, o endpoint `/generate` recebe um resumo de perfil, exercícios disponíveis e até 16 treinos recentes somente quando a pessoa autoriza no app. O Worker não grava esse conteúdo e valida que a resposta use IDs de exercícios do catálogo permitido.

## Configuração única

1. Crie uma chave no [Google AI Studio](https://aistudio.google.com/app/apikey), mantendo o projeto no nível gratuito e sem habilitar faturamento pago. O Gemini pode usar pedidos do nível gratuito para melhorar produtos do Google; não envie dados pessoais, de saúde ou informações confidenciais.
2. No Google Cloud Console, configure a tela OAuth para usuário externo em modo de teste e adicione seu próprio e-mail à lista de usuários de teste. Crie uma credencial OAuth do tipo **Aplicativo da Web** e autorize a origem `https://leonardoreali.github.io`. O login usa somente a identidade básica (`openid`, `email`, `profile`); não adicione permissões do Gmail ou Drive.
3. Crie uma conta Cloudflare gratuita. Instale Node.js e Wrangler (`npm install -g wrangler`) e autentique (`wrangler login`).
4. Nesta pasta, cadastre cada valor como segredo pelo terminal: `wrangler secret put GEMINI_API_KEY`, `wrangler secret put GOOGLE_CLIENT_ID` e `wrangler secret put GOOGLE_ALLOWED_EMAIL`. Cole cada valor no prompt seguro; nenhum deles vai para o repositório. O `GOOGLE_CLIENT_ID` também será inserido na configuração do app; ele é um identificador público, mas o Worker precisa dele para validar a audiência dos tokens.
5. Publique com `wrangler deploy`.
6. Em Perfil → Ajustes no app, informe o Client ID e cole o endereço `https://nina-ai-coach.<seu-subdominio>.workers.dev`.

O Google entrega ao fluxo de login um token com identidade básica (nome, e-mail e foto); o app mantém esse token só em memória até sair ou recarregar. O Worker valida assinatura, emissor, validade, audiência e e-mail verificado; só o e-mail definido em `GOOGLE_ALLOWED_EMAIL` pode chamar a IA. O Worker usa e-mail/identificador somente para validar e limitar pedidos: não grava token, perfil, e-mail ou prompts. O coach recebe apenas a mensagem digitada e as últimas mensagens daquela conversa em memória. O gerador recebe, após autorização a cada uso, somente objetivo, nível, frequência, equipamento, até 16 treinos sem nome, notas, dor ou condições, e os exercícios disponíveis. O Worker limita o usuário autorizado a 10 pedidos por minuto. O rate limit da Cloudflare é aproximado e por localização; a quota gratuita do Gemini é definida pela Google e pode variar por modelo, projeto e disponibilidade. O endpoint não usa ferramentas, pesquisa web, banco de dados ou chamadas pagas.

## Remover/desligar

Apague o campo do endereço em Perfil → Ajustes para desligar no aparelho. Para revogar a chave, remova o Worker na Cloudflare e/ou revogue a chave no Google AI Studio.
