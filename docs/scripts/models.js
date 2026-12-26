/* Small teaching models. No disk access, network calls, or background measurements. */
(() => {
  'use strict';
  const $ = (root, selector) => root.querySelector(selector);
  const numbers = value => value.toLocaleString('zh-CN', {maximumFractionDigits:2});
  const header = (title, type = '分步演示') =>
    '<div class="model-head">' + title + '<small>' + type + '</small></div>';
  const info = '<div class="model-info" aria-live="polite"></div>';

  function makeButtons(host, labels, active, change) {
    host.replaceChildren(...labels.map((label, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.setAttribute('aria-pressed', String(active(i)));
      button.onclick = () => {
        change(i);
        [...host.children].forEach((el,j) => el.setAttribute('aria-pressed',String(active(j))));
      };
      return button;
    }));
  }

  function steps(box, title, names, options) {
    let step = 0;
    box.innerHTML = header(title) + '<div class="buttons"></div><div class="states"></div>' + info;
    const draw = () => {
      const [,state,desc] = options[step];
      $(box,'.states').innerHTML = names.map((n,i) =>
        '<span class="' + (state[i] === 2 ? 'active' : state[i] ? 'reached' : '') + '">' +
        (state[i] === 1 ? '✓ ' : '') + n + '</span>').join('');
      $(box,'.model-info').innerHTML = desc;
    };
    makeButtons($(box,'.buttons'),options.map(x => x[0]), i => i === step, i => {step = i;draw()});
    draw();
  }

  function slider(box, label, min, max, step, initial, format, onChange) {
    const row = document.createElement('label');
    row.className = 'range-row';
    row.innerHTML = '<span>' + label + '</span><input type="range"><output></output>';
    const input = $(row,'input');
    Object.assign(input, {min,max,step,value:initial});
    $(box,'.controls').append(row);
    const update = () => {
      const text = format(+input.value);
      $(row,'output').textContent = text;
      input.setAttribute('aria-valuetext',text);
    };
    input.addEventListener('input', () => {update();onChange()});
    update();
    return () => +input.value;
  }

  const models = {
    write(box) {
      steps(box,'这行数据走到了哪里？',['Python 缓冲','Linux 页缓存','存储设备','父目录同步'],[
        ['1 · write()', [2,0,0,0],
          '<strong>待在进程内。</strong> 假设缓冲区还有空间，这 8 个字节暂时留在 Python 里。另一个进程打开文件，可能只看到空文件。'],
        ['2 · flush()', [1,2,0,0],
          '<strong>新内容已经可见。</strong> 内核接收了字节，其他进程重新读取就能看见。数据可能只在易失内存中，掉电时仍有风险。'],
        ['3 · fsync()', [1,1,2,0],
          '<strong>文件内容完成同步。</strong> 在正确实现持久化的本地存储上，文件数据已获得掉电保护。新文件名所在的目录还没有单独同步。'],
        ['4 · 同步目录', [1,1,1,2],
          '<strong>新名字也完成同步。</strong> 对已存在的父目录打开目录描述符并调用 fsync。若文件通过替换发布，这一步放在替换成功之后。']
      ]);
    },
    metrics(box) {
      box.innerHTML = header('估算稳态 I/O 需求','交互计算') +
        '<div class="controls"></div><div class="metrics" aria-live="polite"></div>' +
        '<p class="hint">这里的并发是时间平均在途量。改变并发时，真实设备的延迟也会变化。下方数值是维持所选条件所需的速率。</p>';
      const sizes = [4,8,16,32,64,128,256,512,1024];
      const bs = slider(box,'每次请求',0,8,1,0,v => sizes[v] + ' KiB', draw);
      const q = slider(box,'平均在途量',1,64,1,8,v => v + ' 个', draw);
      const t = slider(box,'平均延迟',1,200,1,10,v => numbers(v/10) + ' ms',draw);
      function draw() {
        const iops = q()*10000/t();
        const rate = iops*sizes[bs()]/1024;
        $(box,'.metrics').innerHTML = '<div>每秒完成<strong>' + numbers(iops) +
          ' IOPS</strong></div><div>有效带宽<strong>' + numbers(rate) + ' MiB/s</strong></div>';
      }
      draw();
    },
    raid(box) {
      box.innerHTML = header('四块 4 TB 硬盘','故障推演') +
        '<div class="buttons modes"></div><div class="sim-label">点击硬盘切换正常与失效状态</div>' +
        '<div class="buttons disks"></div>' + info +
        '<p class="hint">假定所有条带原本完整，故障是整盘不可读，尚未开始重建。容量按十进制计算，忽略元数据等开销。</p>';
      const failed = new Set();
      const modes = ['RAID 0','RAID 5','RAID 6','RAID 10'];
      const conditions = ['所有盘都必须可读。','一个校验块可恢复一块缺失盘。','两份独立校验可恢复任意两块缺失盘。','A 与 B 互为镜像，C 与 D 互为镜像。每一对至少要留下一块盘。'];
      const names = ['A','B','C','D'];
      let mode = 3;
      function draw() {
        const n = failed.size;
        const ok = mode === 3 ? ![[0,1],[2,3]].some(pair => pair.every(i => failed.has(i))) : n <= mode;
        [...$(box,'.disks').children].forEach((button,i) => {
          button.className = 'lost';
          button.textContent = names[i] + ' · ' + (failed.has(i) ? '失效' : '正常');
        });
        $(box,'.model-info').innerHTML = '<strong>' + modes[mode] + ' · 设计容量 ' +
          [16,12,8,8][mode] + ' TB</strong><p>' + (ok ? '<b>数据仍完整可读。</b> ' :
          '<b class="caution">无法恢复全部数据。</b> ') + conditions[mode] + '</p>';
      }
      makeButtons($(box,'.modes'),modes,i => i === mode,i => {mode = i;draw()});
      makeButtons($(box,'.disks'),names,i => failed.has(i),i => {
        if (failed.has(i)) failed.delete(i);else failed.add(i);
        draw();
      });
      draw();
    },
    quorum(box) {
      box.innerHTML = header('三个固定副本的读写集合','交互推演') +
        '<p class="sim-label">已确认新值的写集合 W</p><div class="buttons writers"></div>' +
        '<p class="sim-label">本次拿到回复的读集合 R</p><div class="buttons readers"></div>' + info +
        '<p class="hint">简化为一次已完成写和一次随后开始的读。各副本保留版本号，读者选取最新版本。不含并发写、替代副本或时钟冲突。</p>';
      const writes = new Set([0,1]), reads = new Set([2]);
      const ids = ['A','B','C'];
      const controls = (set,selector) => {
        makeButtons($(box,selector),ids,i => set.has(i),i => {
          if (set.has(i)) {if (set.size > 1) set.delete(i)}
          else set.add(i);
          draw();
        });
      };
      function draw() {
        const intersection = [...reads].filter(i => writes.has(i));
        const sum = writes.size + reads.size;
        const result = intersection.length ?
          '<b>可见新值。</b> 共有副本 ' + intersection.map(i => ids[i]).join('、') + '。' :
          '<b class="caution">可能只读到旧值。</b> 这两组副本没有交集。';
        $(box,'.model-info').innerHTML = '<strong>W + R = ' + writes.size + ' + ' + reads.size +
          ' = ' + sum + '</strong><p>' + result + (sum > 3 ?
          ' 只要集合大小不变，两组必然相交。' : ' 同样大小的两组有可能互不相交。') + '</p>';
        for (const [selector,set] of [['.writers',writes],['.readers',reads]]) {
          [...$(box,selector).children].forEach((button,i) => {
            button.disabled = set.size === 1 && set.has(i);
            button.textContent = ids[i] + (set.has(i) ? ' ✓' : '');
          });
        }
      }
      controls(writes,'.writers');controls(reads,'.readers');draw();
    },
    raft(box) {
      steps(box,'三台服务器的一次提案',['A · 领导者','B · 跟随者','C · 跟随者'],[
        ['1 · 追加',[2,0,0],
          '<strong>还不能回复成功。</strong> 任期 8 的领导者 A 将本任期新命令持久化在自己的日志里，此时仅有 1 份。'],
        ['2 · 复制',[1,2,0],
          '<strong>形成多数。</strong> B 检查前一条日志匹配后，持久化新条目并回复成功。A 收到回复，知道当前任期的这条命令已在两台机器上。'],
        ['3 · 提交',[2,1,0],
          '<strong>推进提交位置。</strong> A 可将条目标为已提交，按顺序应用到状态机，向客户端返回结果。C 还没有这条日志。'],
        ['4 · 追赶',[1,1,2],
          '<strong>落后者补齐。</strong> A 把缺少的日志和提交位置传给 C，也把提交位置通知 B。跟随者按顺序应用已提交条目。']
      ]);
    },
    hdfs(box) {
      steps(box,'HDFS 写入一个块',['客户端','DataNode 1','DataNode 2','DataNode 3'],[
        ['1 · 定位',[2,0,0,0],'<strong>获取目标。</strong> 客户端向 NameNode 请求分配新块，拿到目标 DataNode 列表。NameNode 不接收数据包。'],
        ['2 · 发包',[1,2,0,0],'<strong>写入流水线。</strong> 客户端把分好的包送给第一个节点，后续包可以连续进入。'],
        ['3 · 转发',[1,1,1,2],'<strong>边写边传。</strong> 节点 1 转发给节点 2，节点 2 转发给节点 3。这里只跟踪同一个包。'],
        ['4 · 确认',[2,1,1,1],'<strong>确认沿反方向返回。</strong> 数据包的确认、文件关闭与强制持久化有各自的语义，不能把普通包确认当成三次 fsync。']
      ]);
    },
    ssd(box) {
      steps(box,'覆盖逻辑页 L0',['物理页 P0','物理页 P1','物理页 P2','新块 P3'],[
        ['1 · 初始',[2,1,0,0],'<strong>L0 → P0，L1 → P1。</strong> P0、P1、P2 同属一个简化的擦除块。P2 还是空闲页。'],
        ['2 · 改写 L0',[0,1,2,0],'<strong>L0 改指 P2。</strong> 控制器把新版本写到空闲页 P2。P0 内容失效，但尚不能直接再次编程。'],
        ['3 · 搬迁',[0,0,1,2],'<strong>L1 → P3。</strong> 回收前先把仍然有效的 P1 搬去另一个块。P2 也必须搬走。'],
        ['4 · 擦除',[0,0,0,1],'<strong>旧块现在可以擦除。</strong> L0 已从 P2 搬到新块的另一个页 P4（图外），L1 在 P3。旧块的三页一起恢复空闲状态。']
      ]);
    }
  };
  for (const box of document.querySelectorAll('[data-model]')) {
    const fn = models[box.dataset.model];
    if (typeof fn === 'function') fn(box);
  }
})();
