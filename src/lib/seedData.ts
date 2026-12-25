import { doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { ASSETS, FAMILY_ID } from './assets';
import { db, handleFirestoreError, OperationType } from './firebase';

export async function seedGweilyFamilyIfNeeded(adminUid: string, adminName: string): Promise<boolean> {
  const metaRef = doc(db, 'app_meta', 'seed_state');
  try {
    const existing = await getDoc(metaRef);
    if (existing.exists() && existing.data()?.seeded === true) {
      return false;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'app_meta/seed_state');
  }

  try {
    const batch = writeBatch(db);
    const now = serverTimestamp();

    // 8 authentic members across 3 generations
    const members = [
      {
        id: 'member-mahmoud-g1',
        fullName: 'محمود جويلي',
        initials: 'مج',
        avatarColor: '#1B2D45',
        coverUrl: ASSETS.oldCairoNostalgia,
        generation: 1,
        branch: 'الفرع الرئيسي - القاهرة',
        relationLabel: 'الجد الكبير',
        city: 'مصر الجديدة، القاهرة',
        bio: 'مؤسس لمة العيلة وحكايات الزمان الجميل على كورنيش النيل.',
        birthday: '01-12',
        birthYear: 1948,
        role: 'member' as const,
        isSeeded: true,
        isOnline: false,
        hasWhatsapp: true,
      },
      {
        id: 'member-fatma-g1',
        fullName: 'فاطمة حسن جويلي',
        initials: 'فح',
        avatarColor: '#B38230',
        coverUrl: ASSETS.oldCairoNostalgia,
        generation: 1,
        branch: 'الفرع الرئيسي - القاهرة',
        relationLabel: 'الجدة',
        city: 'مصر الجديدة، القاهرة',
        bio: 'صاحبة أشهى مائدة جمعة ودعوات الخير للجميع.',
        birthday: '03-21',
        birthYear: 1953,
        role: 'member' as const,
        isSeeded: true,
        isOnline: true,
        hasWhatsapp: true,
      },
      {
        id: 'member-tarek-g2',
        fullName: 'طارق محمود جويلي',
        initials: 'طم',
        avatarColor: '#0F5C6E',
        coverUrl: ASSETS.coverGarden,
        generation: 2,
        branch: 'فرع المهندس طارق',
        relationLabel: 'الابن الأكبر',
        city: 'الشيخ زايد، الجيزة',
        bio: 'مهندس معماري ومحبي السفر العائلي والقهوة الصباحية.',
        birthday: '01-04',
        birthYear: 1974,
        role: 'member' as const,
        isSeeded: true,
        isOnline: true,
        hasWhatsapp: true,
      },
      {
        id: 'member-mona-g2',
        fullName: 'منى عبد الله جويلي',
        initials: 'مع',
        avatarColor: '#5C4B3B',
        coverUrl: ASSETS.coverGarden,
        generation: 2,
        branch: 'فرع المهندس طارق',
        relationLabel: 'زوجة طارق',
        city: 'الشيخ زايد، الجيزة',
        bio: 'عاشقة للتصوير الفوتوغرافي وتوثيق ألبومات ذكريات العيلة.',
        birthday: '08-19',
        birthYear: 1978,
        role: 'member' as const,
        isSeeded: true,
        isOnline: true,
        hasWhatsapp: true,
      },
      {
        id: 'member-khaled-g2',
        fullName: 'خالد محمود جويلي',
        initials: 'خم',
        avatarColor: '#2D4F4A',
        coverUrl: ASSETS.summerBeach,
        generation: 2,
        branch: 'فرع د. خالد',
        relationLabel: 'الابن الأوسط',
        city: 'الإسكندرية',
        bio: 'طبيب أطفال وأب لبطلين، لا يكتمل الصيف بدون رحلة الساحل.',
        birthday: '05-09',
        birthYear: 1979,
        role: 'member' as const,
        isSeeded: true,
        isOnline: false,
        hasWhatsapp: true,
      },
      {
        id: 'member-salma-g2',
        fullName: 'سلمى محمود جويلي',
        initials: 'سم',
        avatarColor: '#4A3B5C',
        coverUrl: ASSETS.weddingCelebration,
        generation: 2,
        branch: 'فرع سلمى',
        relationLabel: 'الابنة الصغرى',
        city: 'المعادي، القاهرة',
        bio: 'أستاذة جامعية ومنظمة مناسبات ولقاءات عائلة جويلي.',
        birthday: '12-30',
        birthYear: 1984,
        role: 'member' as const,
        isSeeded: true,
        isOnline: true,
        hasWhatsapp: true,
      },
      {
        id: 'member-youssef-g3',
        fullName: 'يوسف طارق جويلي',
        initials: 'يط',
        avatarColor: '#3A5A6B',
        coverUrl: ASSETS.heroGathering,
        generation: 3,
        branch: 'فرع المهندس طارق',
        relationLabel: 'حفيد - ابن طارق',
        city: 'الشيخ زايد، الجيزة',
        bio: 'مصمم منتجات رقمية ومصور هاوي.',
        birthday: '01-18',
        birthYear: 2001,
        role: 'member' as const,
        isSeeded: true,
        isOnline: true,
        hasWhatsapp: true,
      },
      {
        id: 'member-nour-g3',
        fullName: 'نور خالد جويلي',
        initials: 'نخ',
        avatarColor: '#6E4C3E',
        coverUrl: ASSETS.summerBeach,
        generation: 3,
        branch: 'فرع د. خالد',
        relationLabel: 'حفيدة - ابنة خالد',
        city: 'الإسكندرية',
        bio: 'طالبة هندسة ومحبة للقراءة والفن والموسيقى.',
        birthday: '04-03',
        birthYear: 2004,
        role: 'member' as const,
        isSeeded: true,
        isOnline: false,
        hasWhatsapp: false,
      },
    ];

    for (const m of members) {
      batch.set(doc(db, 'members', m.id), {
        familyId: FAMILY_ID,
        fullName: m.fullName,
        initials: m.initials,
        avatarColor: m.avatarColor,
        coverUrl: m.coverUrl,
        generation: m.generation,
        branch: m.branch,
        relationLabel: m.relationLabel,
        city: m.city,
        bio: m.bio,
        birthday: m.birthday,
        birthYear: m.birthYear,
        role: m.role,
        isSeeded: m.isSeeded,
        isOnline: m.isOnline,
        hasWhatsapp: m.hasWhatsapp,
        createdAt: now,
        updatedAt: now,
      });
    }

    // Family Tree relationships
    const relationships = [
      { id: 'rel-g1-spouse', fromMemberId: 'member-mahmoud-g1', toMemberId: 'member-fatma-g1', type: 'spouse' },
      { id: 'rel-g2-spouse-1', fromMemberId: 'member-tarek-g2', toMemberId: 'member-mona-g2', type: 'spouse' },
      { id: 'rel-p-tarek', fromMemberId: 'member-mahmoud-g1', toMemberId: 'member-tarek-g2', type: 'parent' },
      { id: 'rel-p-khaled', fromMemberId: 'member-mahmoud-g1', toMemberId: 'member-khaled-g2', type: 'parent' },
      { id: 'rel-p-salma', fromMemberId: 'member-mahmoud-g1', toMemberId: 'member-salma-g2', type: 'parent' },
      { id: 'rel-p-youssef', fromMemberId: 'member-tarek-g2', toMemberId: 'member-youssef-g3', type: 'parent' },
      { id: 'rel-p-nour', fromMemberId: 'member-khaled-g2', toMemberId: 'member-nour-g3', type: 'parent' },
    ];

    for (const rel of relationships) {
      batch.set(doc(db, 'family_relationships', rel.id), {
        familyId: FAMILY_ID,
        fromMemberId: rel.fromMemberId,
        toMemberId: rel.toMemberId,
        type: rel.type,
        createdBy: adminUid,
        createdAt: now,
      });
    }

    // Seed Invite Code
    batch.set(doc(db, 'invite_codes', 'GWEILY-2026'), {
      familyId: FAMILY_ID,
      code: 'GWEILY-2026',
      label: 'كود دعوة عائلي عام',
      createdBy: adminUid,
      maxUses: 25,
      usesCount: 0,
      active: true,
      createdAt: now,
      updatedAt: now,
    });

    // Seed Posts
    const posts = [
      {
        id: 'post-welcome-gathering',
        authorId: 'member-salma-g2',
        authorName: 'سلمى محمود جويلي',
        authorInitials: 'سم',
        authorColor: '#4A3B5C',
        content: 'الحمد لله كانت لمة الجمعة الأخيرة من أجمل سهرات السنة! ضحك، حكايات، وشاي بالنعناع تحت أنوار الحديقة. ربنا يديم لمتنا وبارك لنا في أهلنا دايماً.',
        imageUrl: ASSETS.heroGathering,
        feeling: 'سعيد وممتن',
        taggedMemberNames: ['محمود جويلي', 'فاطمة حسن جويلي', 'طارق محمود جويلي'],
        commentCount: 2,
        reactionCount: 7,
      },
      {
        id: 'post-coffee-morning',
        authorId: 'member-tarek-g2',
        authorName: 'طارق محمود جويلي',
        authorInitials: 'طم',
        authorColor: '#0F5C6E',
        content: 'صباح الخير على أحلى عيلة! فنجان قهوة مظبوط وبعض البسكويت البيتي من إيدين الحاجة فاطمة قبل بداية أسبوع جديد مليان خير وبركة.',
        imageUrl: ASSETS.coffeeMorning,
        feeling: 'قهوة الصباح',
        taggedMemberNames: ['فاطمة حسن جويلي'],
        commentCount: 1,
        reactionCount: 5,
      },
      {
        id: 'post-summer-memory',
        authorId: 'member-mona-g2',
        authorName: 'منى عبد الله جويلي',
        authorInitials: 'مع',
        authorColor: '#5C4B3B',
        content: 'مين مستعد لتخطيط مصيف 2027؟ أضفت صور رحلة الساحل السابقة في ألبوم الذكريات عشان نختار الموعد الأنسب للجميع من بدري.',
        imageUrl: ASSETS.summerBeach,
        feeling: 'مشتاق للّمة',
        taggedMemberNames: ['خالد محمود جويلي', 'نور خالد جويلي'],
        commentCount: 1,
        reactionCount: 4,
      },
      {
        id: 'post-cairo-nostalgia',
        authorId: 'member-fatma-g1',
        authorName: 'فاطمة حسن جويلي',
        authorInitials: 'فح',
        authorColor: '#B38230',
        content: 'لقيت الصورة القديمة دي لبلكونة النيل من أيام زمان. كل ركن فيها شايل حكاية ودعوة حلوة. ربنا يحفظ أولادنا وأحفادنا ويجمعهم على خير.',
        imageUrl: ASSETS.oldCairoNostalgia,
        feeling: 'فخور بالعيلة',
        taggedMemberNames: ['محمود جويلي'],
        commentCount: 1,
        reactionCount: 9,
      },
    ];

    for (const p of posts) {
      batch.set(doc(db, 'posts', p.id), {
        familyId: FAMILY_ID,
        ...p,
        createdAt: now,
        updatedAt: now,
      });
    }

    // Seed Comments
    batch.set(doc(db, 'posts', 'post-welcome-gathering', 'comments', 'cmt-1'), {
      postId: 'post-welcome-gathering',
      authorId: 'member-tarek-g2',
      authorName: 'طارق محمود جويلي',
      authorInitials: 'طم',
      authorColor: '#0F5C6E',
      content: 'تسلم إيدك يا سلمى على التنظيم الرائع، فعلاً كانت أمسية لا تُنسى!',
      createdAt: now,
    });
    batch.set(doc(db, 'posts', 'post-welcome-gathering', 'comments', 'cmt-2'), {
      postId: 'post-welcome-gathering',
      authorId: 'member-youssef-g3',
      authorName: 'يوسف طارق جويلي',
      authorInitials: 'يط',
      authorColor: '#3A5A6B',
      parentCommentId: 'cmt-1',
      content: 'أحلى حاجة في السهرة كانت حكايات جدي عن زمان.',
      createdAt: now,
    });
    batch.set(doc(db, 'posts', 'post-coffee-morning', 'comments', 'cmt-3'), {
      postId: 'post-coffee-morning',
      authorId: 'member-khaled-g2',
      authorName: 'خالد محمود جويلي',
      authorInitials: 'خم',
      authorColor: '#2D4F4A',
      content: 'ألف هنا وشفا، احجزلي فنجان لما أرجع من إسكندرية!',
      createdAt: now,
    });
    batch.set(doc(db, 'posts', 'post-summer-memory', 'comments', 'cmt-4'), {
      postId: 'post-summer-memory',
      authorId: 'member-nour-g3',
      authorName: 'نور خالد جويلي',
      authorInitials: 'نخ',
      authorColor: '#6E4C3E',
      content: 'أنا جاهزة من دلوقتي! شهر يوليو ممتاز بعد الامتحانات.',
      createdAt: now,
    });
    batch.set(doc(db, 'posts', 'post-cairo-nostalgia', 'comments', 'cmt-5'), {
      postId: 'post-cairo-nostalgia',
      authorId: 'member-salma-g2',
      authorName: 'سلمى محمود جويلي',
      authorInitials: 'سم',
      authorColor: '#4A3B5C',
      content: 'الله يبارك في صحتك يا أمي، أحلى صورة في الألبوم كله.',
      createdAt: now,
    });

    // Seed Albums & Photos
    const albums = [
      {
        id: 'album-summer-2026',
        title: 'مصيف الساحل 2026',
        description: 'أجمل أيام الصيف والبحر مع العيلة في الساحل الشمالي.',
        coverUrl: ASSETS.summerBeach,
        eventDate: 'أغسطس 2026',
        createdBy: 'member-mona-g2',
        createdByName: 'منى عبد الله جويلي',
        photoCount: 2,
      },
      {
        id: 'album-wedding-memories',
        title: 'ليالي الأفراح والمناسبات',
        description: 'لحظات البهجة والاحتفال في أفراح عائلة جويلي.',
        coverUrl: ASSETS.weddingCelebration,
        eventDate: 'مايو 2026',
        createdBy: 'member-salma-g2',
        createdByName: 'سلمى محمود جويلي',
        photoCount: 2,
      },
      {
        id: 'album-vintage-cairo',
        title: 'صور قديمة وذكريات النيل',
        description: 'أرشيف عائلي دافئ من بلكونات القاهرة القديمة.',
        coverUrl: ASSETS.oldCairoNostalgia,
        eventDate: 'أرشيف العيلة',
        createdBy: 'member-fatma-g1',
        createdByName: 'فاطمة حسن جويلي',
        photoCount: 1,
      },
    ];

    for (const a of albums) {
      batch.set(doc(db, 'albums', a.id), {
        familyId: FAMILY_ID,
        ...a,
        createdAt: now,
        updatedAt: now,
      });
    }

    batch.set(doc(db, 'albums', 'album-summer-2026', 'photos', 'ph-1'), {
      albumId: 'album-summer-2026',
      imageUrl: ASSETS.summerBeach,
      caption: 'صباح هادئ على البحر قبل تجمع العيلة على الغداء.',
      uploadedBy: 'member-mona-g2',
      uploadedByName: 'منى عبد الله جويلي',
      createdAt: now,
    });
    batch.set(doc(db, 'albums', 'album-summer-2026', 'photos', 'ph-2'), {
      albumId: 'album-summer-2026',
      imageUrl: ASSETS.coverGarden,
      caption: 'غروب الشمس من شرفة الاستراحة.',
      uploadedBy: 'member-youssef-g3',
      uploadedByName: 'يوسف طارق جويلي',
      createdAt: now,
    });
    batch.set(doc(db, 'albums', 'album-wedding-memories', 'photos', 'ph-3'), {
      albumId: 'album-wedding-memories',
      imageUrl: ASSETS.weddingCelebration,
      caption: 'زينة الفرح بالياسمين والفوانيس الدافئة.',
      uploadedBy: 'member-salma-g2',
      uploadedByName: 'سلمى محمود جويلي',
      createdAt: now,
    });
    batch.set(doc(db, 'albums', 'album-wedding-memories', 'photos', 'ph-4'), {
      albumId: 'album-wedding-memories',
      imageUrl: ASSETS.heroGathering,
      caption: 'عشاء العيلة الكبير بعد عقد القران.',
      uploadedBy: 'member-tarek-g2',
      uploadedByName: 'طارق محمود جويلي',
      createdAt: now,
    });
    batch.set(doc(db, 'albums', 'album-vintage-cairo', 'photos', 'ph-5'), {
      albumId: 'album-vintage-cairo',
      imageUrl: ASSETS.oldCairoNostalgia,
      caption: 'الشاي بالنعناع وقت الغروب على ضفاف النيل.',
      uploadedBy: 'member-fatma-g1',
      uploadedByName: 'فاطمة حسن جويلي',
      createdAt: now,
    });

    // Seed Events
    const events = [
      {
        id: 'evt-new-year-dinner',
        title: 'عشاء لمّة بداية العام الجديد',
        description: 'تجمع عائلي دافئ للاحتفال ببداية السنة الجديدة وتبادل الهدايا للأحفاد.',
        eventType: 'reunion',
        eventDate: '2027-01-02',
        eventTime: '19:30',
        location: 'حديقة منزل الجد - مصر الجديدة',
        coverUrl: ASSETS.heroGathering,
        createdBy: 'member-salma-g2',
        createdByName: 'سلمى محمود جويلي',
        goingCount: 6,
        maybeCount: 2,
      },
      {
        id: 'evt-tarek-birthday',
        title: 'عيد ميلاد المهندس طارق',
        description: 'احتفال بسيط بالقهوة والتورتة في بيت الشيخ زايد.',
        eventType: 'birthday',
        eventDate: '2027-01-04',
        eventTime: '18:00',
        location: 'الشيخ زايد، الجيزة',
        coverUrl: ASSETS.coffeeMorning,
        createdBy: 'member-mona-g2',
        createdByName: 'منى عبد الله جويلي',
        goingCount: 4,
        maybeCount: 1,
      },
      {
        id: 'evt-engagement-spring',
        title: 'حفل خطوبة يوسف العائلي',
        description: 'دعوة خاصة لكل أفراد عائلة جويلي لحضور حفل الخطوبة في الحديقة.',
        eventType: 'wedding',
        eventDate: '2027-02-14',
        eventTime: '17:00',
        location: 'فيلا الحديقة - المعادي',
        coverUrl: ASSETS.weddingCelebration,
        createdBy: 'member-tarek-g2',
        createdByName: 'طارق محمود جويلي',
        goingCount: 8,
        maybeCount: 0,
      },
    ];

    for (const ev of events) {
      batch.set(doc(db, 'events', ev.id), {
        familyId: FAMILY_ID,
        ...ev,
        createdAt: now,
        updatedAt: now,
      });
    }

    // Seed Family Group Chat
    batch.set(doc(db, 'chat_threads', 'family-group'), {
      familyId: FAMILY_ID,
      type: 'group',
      title: 'مجموعة عائلة جويلي',
      participantIds: [],
      lastMessageText: 'أهلاً بكم جميعاً في بيت العيلة الرقمي!',
      lastSenderName: adminName,
      updatedAt: now,
    });

    batch.set(doc(db, 'chat_threads', 'family-group', 'messages', 'msg-welcome-1'), {
      threadId: 'family-group',
      senderId: 'member-salma-g2',
      senderName: 'سلمى محمود جويلي',
      senderInitials: 'سم',
      senderColor: '#4A3B5C',
      content: 'مساء الخير يا جماعة! فكرة منصة جويلي الخاصة بالعيلة دي فكرة هايلة جداً عشان نفضل دايماً متجمعين.',
      createdAt: now,
    });
    batch.set(doc(db, 'chat_threads', 'family-group', 'messages', 'msg-welcome-2'), {
      threadId: 'family-group',
      senderId: 'member-tarek-g2',
      senderName: 'طارق محمود جويلي',
      senderInitials: 'طم',
      senderColor: '#0F5C6E',
      content: 'فعلاً أحلى حاجة إن كل صورنا ومناسباتنا في مكان واحد خاص وآمن.',
      createdAt: now,
    });

    // Mark seeded sentinel
    batch.set(metaRef, {
      seeded: true,
      seededBy: adminUid,
      updatedAt: now,
    });

    await batch.commit();
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'seedGweilyFamily');
  }
}
