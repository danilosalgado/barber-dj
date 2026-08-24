import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";

/**
 * Dados de demonstração.
 *
 * A barbearia é fictícia de ponta a ponta — nome, endereços, equipe e
 * clientes são inventados. Serve para abrir o sistema e já ver agenda cheia,
 * faturamento e insights funcionando.
 */

const prisma = new PrismaClient();

const HOUR = 60;

async function main() {
  console.log("Limpando dados anteriores…");
  await prisma.organization.deleteMany({ where: { slug: "black-jack-barber" } });

  console.log("Criando organização…");
  const org = await prisma.organization.create({
    data: {
      name: "Black Jack Barber",
      slug: "black-jack-barber",
      tagline: "Navalha, toalha quente e tempo bem gasto.",
      about:
        "Três casas, uma régua só: corte feito com calma, barba no fio da navalha e a conversa que sobra. Aberta desde 2016.",
      whatsapp: "5511900000000",
      instagram: "blackjackbarber",
      timezone: "America/Sao_Paulo",
      noShowAfterMinutes: 10,
      cancelFreeUntilHours: 4,
      minLeadTimeMinutes: 30,
      maxAdvanceDays: 60,
      slotStepMinutes: 15,
    },
  });

  console.log("Criando serviços…");
  const serviceSpecs = [
    { name: "Corte masculino", slug: "corte", price: 7000, duration: 40, cat: "CABELO", featured: true,
      desc: "Máquina, tesoura e acabamento na navalha." },
    { name: "Barba", slug: "barba", price: 5000, duration: 30, cat: "BARBA", featured: true,
      desc: "Toalha quente, óleo e navalha." },
    { name: "Corte + barba", slug: "corte-barba", price: 11000, duration: 70, cat: "COMBO", featured: true,
      desc: "O ritual completo, sem pressa." },
    { name: "Corte infantil", slug: "corte-infantil", price: 6000, duration: 40, cat: "INFANTIL",
      desc: "Até 12 anos, com paciência inclusa." },
    { name: "Acabamento", slug: "acabamento", price: 3000, duration: 15, cat: "CABELO",
      desc: "Pezinho e contorno entre um corte e outro." },
    { name: "Hidratação capilar", slug: "hidratacao", price: 4500, duration: 25, cat: "TRATAMENTO",
      desc: "Máscara e massagem no couro cabeludo." },
  ] as const;

  const services = [];
  for (const [index, spec] of serviceSpecs.entries()) {
    services.push(
      await prisma.service.create({
        data: {
          organizationId: org.id,
          name: spec.name,
          slug: spec.slug,
          description: spec.desc,
          category: spec.cat,
          priceCents: spec.price,
          durationMin: spec.duration,
          bufferMin: 5,
          commissionPct: 40,
          featured: "featured" in spec ? spec.featured : false,
          sortOrder: index,
        },
      }),
    );
  }

  console.log("Criando unidades…");
  const locationSpecs = [
    {
      name: "Centro", slug: "centro", headline: "Casa original",
      address: "Rua das Palmeiras, 118", district: "Centro", phone: "1130000001",
      weekday: { open: 10 * HOUR, close: 21 * HOUR },
      saturday: { open: 9 * HOUR, close: 19 * HOUR, lastEntry: 18 * HOUR },
      sunday: null,
    },
    {
      name: "Jardim Norte", slug: "jardim-norte", headline: "Bairro",
      address: "Av. Anhanguera, 2450", district: "Jardim Norte", phone: "1130000002",
      weekday: { open: 10 * HOUR, close: 21 * HOUR },
      saturday: { open: 9 * HOUR, close: 19 * HOUR, lastEntry: 18 * HOUR },
      sunday: null,
    },
    {
      name: "Shopping Vale", slug: "shopping-vale", headline: "Shopping",
      address: "Av. das Nações, 900 — Loja 212", district: "Vale", phone: "1130000003",
      weekday: { open: 10 * HOUR, close: 22 * HOUR },
      saturday: { open: 10 * HOUR, close: 22 * HOUR },
      sunday: { open: 14 * HOUR, close: 20 * HOUR },
    },
  ];

  const locations = [];
  for (const [index, spec] of locationSpecs.entries()) {
    const location = await prisma.location.create({
      data: {
        organizationId: org.id,
        name: spec.name,
        slug: spec.slug,
        headline: spec.headline,
        addressLine: spec.address,
        district: spec.district,
        city: "São Paulo",
        state: "SP",
        phone: spec.phone,
        sortOrder: index,
        businessHours: {
          create: Array.from({ length: 7 }, (_, weekday) => {
            if (weekday === 0) {
              return spec.sunday
                ? { weekday, openMin: spec.sunday.open, closeMin: spec.sunday.close, closed: false }
                : { weekday, openMin: 0, closeMin: 0, closed: true };
            }
            if (weekday === 6) {
              return {
                weekday,
                openMin: spec.saturday.open,
                closeMin: spec.saturday.close,
                lastEntryMin: "lastEntry" in spec.saturday ? spec.saturday.lastEntry : null,
                closed: false,
              };
            }
            return {
              weekday,
              openMin: spec.weekday.open,
              closeMin: spec.weekday.close,
              closed: false,
            };
          }),
        },
      },
    });
    locations.push(location);
  }

  console.log("Criando equipe…");
  const firstNames = [
    "Rafael", "Diego", "Caio", "Tiago", "Bruno", "Otávio",
    "Vinícius", "Marcelo", "Igor", "Henrique", "Leandro", "Fábio",
  ];
  const lastNames = [
    "Moraes", "Batista", "Camargo", "Nogueira", "Prado", "Ferraz",
    "Rocha", "Bittencourt", "Siqueira", "Amaral", "Teixeira", "Vasques",
  ];
  const specialtyPool = [
    ["Corte clássico", "Navalha"],
    ["Degradê", "Máquina"],
    ["Barba desenhada", "Toalha quente"],
    ["Tesoura", "Corte social"],
  ];

  const barbers = [];
  for (let i = 0; i < 12; i += 1) {
    const location = locations[i % locations.length]!;
    const barber = await prisma.barber.create({
      data: {
        organizationId: org.id,
        locationId: location.id,
        name: `${firstNames[i]} ${lastNames[i]}`,
        specialties: specialtyPool[i % specialtyPool.length]!,
        bio: "Atende com hora marcada e termina no horário.",
        ratingAvg: Number((4.4 + (i % 6) * 0.1).toFixed(1)),
        ratingCount: 40 + i * 7,
        servedCount: 300 + i * 41,
        commissionPct: 40,
        sortOrder: i,
        workingHours: {
          create: Array.from({ length: 7 }, (_, weekday) => {
            // Cada barbeiro tem uma folga fixa no meio da semana.
            const dayOff = weekday === 0 || weekday === ((i % 5) + 1);
            return {
              weekday,
              startMin: weekday === 6 ? 9 * HOUR : 10 * HOUR,
              endMin: weekday === 6 ? 19 * HOUR : 21 * HOUR,
              breakStartMin: dayOff ? null : 13 * HOUR,
              breakEndMin: dayOff ? null : 14 * HOUR,
              dayOff,
            };
          }),
        },
        // Todo barbeiro faz todos os serviços, exceto infantil só em metade.
        services: {
          create: services
            .filter((s) => s.slug !== "corte-infantil" || i % 2 === 0)
            .map((s) => ({ serviceId: s.id })),
        },
      },
    });
    barbers.push(barber);
  }

  console.log("Criando clientes…");
  const clientRows = Array.from({ length: 300 }, (_, i) => {
    const daysAgo = i % 7 === 0 ? 60 + (i % 40) : (i % 45) + 1;
    const lastVisit = new Date();
    lastVisit.setDate(lastVisit.getDate() - daysAgo);

    const visits = 1 + (i % 14);
    const spent = visits * (5000 + (i % 5) * 1500);

    return {
      organizationId: org.id,
      name: `${firstNames[i % firstNames.length]} ${lastNames[(i * 3) % lastNames.length]}`,
      // Faixa 5511 9 + sequencial: fictícia e única.
      phone: `5511${String(900000000 + i).padStart(9, "0")}`,
      email: i % 3 === 0 ? `cliente${i}@exemplo.com` : null,
      marketingOptIn: i % 4 !== 0,
      visitsCount: visits,
      totalSpentCents: spent,
      lastVisitAt: lastVisit,
      tags: spent > 100000 ? ["VIP"] : daysAgo > 45 ? ["Inativo"] : ["Cliente"],
    };
  });
  await prisma.client.createMany({ data: clientRows });
  const clients = await prisma.client.findMany({
    where: { organizationId: org.id },
    select: { id: true },
  });

  console.log("Criando agenda e histórico…");
  const now = new Date();
  let created = 0;

  // Sete dias para trás (concluídos) e sete para frente (confirmados).
  for (let dayOffset = -7; dayOffset <= 7; dayOffset += 1) {
    const day = new Date(now);
    day.setDate(day.getDate() + dayOffset);
    if (day.getDay() === 0) continue; // domingo, casas fechadas

    for (let n = 0; n < 9; n += 1) {
      const barber = barbers[(created + n) % barbers.length]!;
      const workday = barber.locationId;
      const service = services[(created + n) % 3]!; // corte, barba ou combo
      const client = clients[(created * 7 + n) % clients.length]!;

      const startsAt = new Date(day);
      startsAt.setHours(10 + ((created + n) % 9), (n % 2) * 30, 0, 0);
      const endsAt = new Date(startsAt.getTime() + service.durationMin * 60000);

      const isPast = startsAt < now;

      try {
        const appointment = await prisma.appointment.create({
          data: {
            organizationId: org.id,
            locationId: workday,
            barberId: barber.id,
            clientId: client.id,
            code: `BJ${String(created + n).padStart(4, "0")}`,
            manageToken: `${randomUUID()}.seed`,
            startsAt,
            endsAt,
            status: isPast ? (n === 3 ? "NO_SHOW" : "COMPLETED") : "CONFIRMED",
            channel: "ONLINE",
            totalCents: service.priceCents,
            completedAt: isPast && n !== 3 ? endsAt : null,
            services: {
              create: {
                serviceId: service.id,
                nameSnapshot: service.name,
                priceCents: service.priceCents,
                durationMin: service.durationMin,
                commissionPct: 40,
              },
            },
          },
        });

        if (isPast && n !== 3) {
          await prisma.payment.create({
            data: {
              organizationId: org.id,
              appointmentId: appointment.id,
              kind: "FULL",
              method: n % 2 === 0 ? "PIX" : "CREDIT_CARD",
              status: "PAID",
              amountCents: service.priceCents,
              paidAt: endsAt,
            },
          });
          await prisma.commission.create({
            data: {
              appointmentId: appointment.id,
              barberId: barber.id,
              baseCents: service.priceCents,
              percent: 40,
              amountCents: Math.round(service.priceCents * 0.4),
            },
          });
        }
      } catch {
        // Colisão de horário no gerador — ignora e segue.
      }
      created += 1;
    }
  }

  console.log("\n✓ Seed concluído");
  console.log(`  Barbearia:  ${org.name}`);
  console.log(`  Unidades:   ${locations.length}`);
  console.log(`  Equipe:     ${barbers.length}`);
  console.log(`  Serviços:   ${services.length}`);
  console.log(`  Clientes:   ${clients.length}`);
  console.log(`\n  Link público: /${org.slug}`);
  console.log(`  Agendamento:  /${org.slug}/agendar`);
  console.log(`  Painel:       /admin\n`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
