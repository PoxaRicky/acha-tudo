[33mcommit ec43b194a46e4053f52d87b7b0abc58b2607cba6[m[33m ([m[1;36mHEAD[m[33m -> [m[1;32mmain[m[33m, [m[1;31morigin/main[m[33m, [m[1;31morigin/HEAD[m[33m)[m
Author: PoxaRicky <henriquecampos1414@gmail.com>
Date:   Sat Nov 28 12:19:45 2026 -0300

    fix: liberar disparo manual na Etapa 2 da Esteira ignorando travas do piloto

 src/app/(painel)/fila/page.tsx | 8 [32m++++[m[31m----[m
 1 file changed, 4 insertions(+), 4 deletions(-)

[33mcommit 7c6a31d786bd8656998c605e55ceb77f5b8d4a0d[m
Author: PoxaRicky <henriquecampos1414@gmail.com>
Date:   Fri Nov 27 17:21:20 2026 -0300

    fix: markOnlineOnConnect e auto-sync a cada 60s para espelhamento de grupos

 servicos/whatsapp/src/index.ts | 15 [32m++++++++++++++[m[31m-[m
 1 file changed, 14 insertions(+), 1 deletion(-)

[33mcommit e60c8c66be923481510f5b8d277ac6cba4c5ec20[m
Author: PoxaRicky <henriquecampos1414@gmail.com>
Date:   Fri Nov 27 17:00:07 2026 -0300

    fix: miniaturas HD 1080x960 com sharp (balao largo no iPhone) + inicio automatico e README para leigos

 README.md                                  | 109 [32m++++++++++++++[m[31m------[m
 ativar-inicio-automatico.bat               |  11 [32m++[m
 desativar-inicio-automatico.bat            |   6 [32m++[m
 iniciar.bat                                |  16 [32m+++[m
 instalar.bat                               |  44 [32m+++[m[31m-----[m
 servicos/whatsapp/package-lock.json        |  32 [32m+[m[31m-----[m
 servicos/whatsapp/package.json             |   1 [32m+[m
 servicos/whatsapp/src/index.ts             | 160 [32m++++++++++++++++++++++++[m[31m-----[m
 src/app/api/ofertas/[id]/disparar/route.ts |   7 [32m+[m[31m-[m
 src/lib/coletor.ts                         |   8 [32m+[m[31m-[m
 src/lib/disparador.ts                      |   7 [32m+[m[31m-[m
 11 files changed, 279 insertions(+), 122 deletions(-)

[33mcommit 476cf1676f6cb67d0432c5977fb1e7a076b7851f[m
Author: PoxaRicky <henriquecampos1414@gmail.com>
Date:   Fri Nov 27 16:32:37 2026 -0300

    fix: priorizar ofertas afiliadas e mais novas e reforcar espelho de grupos no Baileys v7

 servicos/whatsapp/src/index.ts    | 360 [32m+++++++++++++++++++++++++++++[m[31m---------[m
 src/app/(painel)/fila/page.tsx    |  82 [32m++++++[m[31m---[m
 src/app/(painel)/ofertas/page.tsx |  45 [32m+++[m[31m--[m
 src/app/api/ofertas/route.ts      |  66 [32m++++++[m[31m-[m
 src/lib/automacao.ts              |  94 [32m++++++++[m[31m--[m
 src/lib/coletor.ts                |  46 [32m+++[m[31m--[m
 6 files changed, 540 insertions(+), 153 deletions(-)

[33mcommit 35e52cf86cfffc09676144547dd6af169f719f69[m
Author: PoxaRicky <henriquecampos1414@gmail.com>
Date:   Fri Nov 27 16:09:33 2026 -0300

    chore: tipagem explicita em desembruharMensagemWa

 servicos/whatsapp/src/index.ts | 2 [32m+[m[31m-[m
 1 file changed, 1 insertion(+), 1 deletion(-)
