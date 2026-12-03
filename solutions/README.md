# 解答

老師用的參考解答，都是網站的「作品檔」：學習目標先選對（C++ 的解答要選 C++，或網址加 `&target=cpp`），打開那一題，右上角「檔案」→「匯入作品資料」選這裡的 `.json`，就會看到變數表、流程圖，第四步可以直接跑測資。在別題匯入也可以，網站會問要不要切換到那一題。

每一題的解答都在網站上跑過題目全部的測資（輸出跟預期一樣），「看程式」轉出來的程式也看過。流程圖是用網站「看程式 → 編輯」套用回流程圖時的自動排版畫的，太寬的可以用畫布右下角的 －／＋ 縮小看。

## 資料夾

```
solutions/
  課程代號/            課程（跟網址 ?course= 一樣，例如 life、adv）
    學習目標/          cpp、python、scratch、blockly
      序號_題目名稱.json  序號是題目在課程裡的順序
```

其他課程、其他學習目標的解答照這個方式放。表格裡的「代號」是網址 ?w=課程&h=題目 的 h。

## 生活中的解題（C++）

`life/cpp/`

| 單元 | 檔案 | 代號 | 解法 |
| --- | --- | --- | --- |
| 輸出與輸入 | [01_歡迎光臨.json](life/cpp/01_歡迎光臨.json) | o1 | 輸出兩行固定的字 |
|  | [02_點餐複誦.json](life/cpp/02_點餐複誦.json) | io1 | 輸入餐點名稱，輸出「您點的是：」加上餐點 |
|  | [03_飲料總價.json](life/cpp/03_飲料總價.json) | io2 | 輸入杯數，算出總價 |
|  | [04_分披薩.json](life/cpp/04_分披薩.json) | io3 | 輸入片數和人數，算每人幾片、剩幾片 |
| 選擇結構（if、if / else） | [05_集點貼紙.json](life/cpp/05_集點貼紙.json) | if1 | 滿 100 元送貼紙，最後都說謝謝光臨 |
|  | [06_要不要帶傘.json](life/cpp/06_要不要帶傘.json) | if2 | 降雨機率 50 以上要帶傘 |
| 多重條件（and、or） | [07_雲霄飛車.json](life/cpp/07_雲霄飛車.json) | if3 | 身高 120 以上而且 7 歲以上才能搭 |
|  | [08_電影票.json](life/cpp/08_電影票.json) | if4 | 12 歲以下或 65 歲以上 150 元，其他 300 元 |
| 巢狀條件 | [09_外送運費.json](life/cpp/09_外送運費.json) | if5 | 先看訂單金額，再看距離，決定運費 |
| 次數迴圈 | [10_跑操場.json](life/cpp/10_跑操場.json) | f1 | 跑幾圈就輸出幾行「第 i 圈」，最後輸出完成 |
|  | [11_量體溫.json](life/cpp/11_量體溫.json) | f2 | 5 位同學，每位量完就判斷發燒還是正常 |
|  | [12_每日步數.json](life/cpp/12_每日步數.json) | f3 | 7 天，每天的步數分成三種 |
| 條件迴圈 | [13_存錢買遊戲機.json](life/cpp/13_存錢買遊戲機.json) | w1 | 一週一週存，存到夠買為止，數存了幾週 |
|  | [14_密碼鎖.json](life/cpp/14_密碼鎖.json) | w2 | 一直輸入密碼，對了才開門 |
|  | [15_猜數字.json](life/cpp/15_猜數字.json) | w3 | 一直猜到猜中，每次說太大或太小，最後說猜了幾次 |
| 讀到結束為止（-1、EOF） | [16_班級募款箱.json](life/cpp/16_班級募款箱.json) | end1 | 先讀一個，不是 -1 才算進去，算完再讀下一個；讀到 -1 就停（-1 不算錢） |
|  | [17_便利商店結帳.json](life/cpp/17_便利商店結帳.json) | eof1 | 不知道有幾件：一直輸入價格到沒有資料，每讀到一件就數一件、加進總金額 |
|  | [18_找出不及格的同學.json](life/cpp/18_找出不及格的同學.json) | eof2 | 每一輪讀一行的座號和分數，讀到沒有資料就停；不及格就輸出座號、數一個 |
| 巢狀迴圈 | [19_存錢筒湊零錢.json](life/cpp/19_存錢筒湊零錢.json) | n1 | 10 元、50 元各試 0 到 10 枚，剛好湊出的就算一種 |
|  | [20_教室座位表.json](life/cpp/20_教室座位表.json) | n2 | 外層迴圈是排，內層迴圈是號，一排接成一行輸出 |
| 陣列與 vector | [21_基本操作｜陣列：存進去、讀出來、改一格.json](life/cpp/21_基本操作｜陣列：存進去、讀出來、改一格.json) | arr_basic | 存 5 個數字，輸出第 k 個，再把它改成 0 輸出整個陣列 |
|  | [22_基本操作｜vector：一直加到最後面.json](life/cpp/22_基本操作｜vector：一直加到最後面.json) | vec_basic | 不知道有幾張，拿到一張就 push_back，輸入 0 停 |
|  | [23_查詢步數紀錄.json](life/cpp/23_查詢步數紀錄.json) | arr1 | 七天的步數存進陣列，查星期 n |
|  | [24_交換座位.json](life/cpp/24_交換座位.json) | arr2 | 先把一個名字暫存起來，再交換兩個位置 |
| 陣列搭配迴圈 | [25_一週步數統計.json](life/cpp/25_一週步數統計.json) | arr3 | 加總七天的步數，再找最多的是哪一天 |
|  | [26_倒著播放歌單.json](life/cpp/26_倒著播放歌單.json) | arr4 | 存進陣列後，索引從最後一個往回數 |
|  | [27_每天氣溫變化.json](life/cpp/27_每天氣溫變化.json) | arr5 | 今天減昨天：從第二天（索引 1）開始 |
| 字串 | [28_基本操作｜字串：長度、一個字一個字看.json](life/cpp/28_基本操作｜字串：長度、一個字一個字看.json) | str_basic | 用 s.length() 知道有幾個字，i 從 0 到 s.length() - 1 一個一個輸出 s[i] |
|  | [29_密碼夠不夠安全.json](life/cpp/29_密碼夠不夠安全.json) | str1 | 一個字一個字看：isalpha 是英文字母、isdigit 是數字，各數一個；最後看長度和兩個數 |
|  | [30_前後念都一樣（回文）.json](life/cpp/30_前後念都一樣（回文）.json) | str2 | 從最後一個字往前，一個一個接到 rev 後面；rev 跟原本的一樣就是回文 |
| 二維陣列（二維 vector） | [31_基本操作｜二維陣列：存進去、讀出來、改一格.json](life/cpp/31_基本操作｜二維陣列：存進去、讀出來、改一格.json) | grid_basic | 建立 2 列 3 行的表格，兩層迴圈一格一格輸入；改一格是 g[r][c] 設為 0；輸出時每一列接成一行 |
|  | [32_成績表：每人總分、每科最高分.json](life/cpp/32_成績表：每人總分、每科最高分.json) | grid1 | 一列加起來是一位同學的總分（外層是列）；一行找最大是一科的最高分（外層是行） |
|  | [33_電影院找空位.json](life/cpp/33_電影院找空位.json) | grid2 | 每一排數有幾個 0，輸出；比目前最多的還多才換（一樣多不換，所以留下前面的） |
| 排序：泡泡排序 | [34_按身高排隊.json](life/cpp/34_按身高排隊.json) | sort1 | 泡泡排序：相鄰兩個比，前面比較大就交換 |
| 搜尋：一個一個找、二分搜尋 | [35_查會員卡.json](life/cpp/35_查會員卡.json) | find1 | 從第一個開始比，找到就 break |
|  | [36_圖書館找書.json](life/cpp/36_圖書館找書.json) | find2 | 二分搜尋：看中間那本，太小往右半找、太大往左半找 |
| 挑戰：怎麼買最划算（背包問題） | [37_夜市怎麼買最開心.json](life/cpp/37_夜市怎麼買最開心.json) | bag1 | 3 樣東西各買或不買（0 或 1），試完 8 種，留下最開心的 |

## 生活中的演算法（C++）

`adv/cpp/`

| 單元 | 檔案 | 代號 | 解法 |
| --- | --- | --- | --- |
| 指標與 linked list | [01_基本操作｜linked list：用指標串起來.json](adv/cpp/01_基本操作｜linked%20list：用指標串起來.json) | ll_build | 每讀一個數字就 new 一個節點放到最前面，最後從 head 沿著 next 走到 nullptr |
|  | [02_基本操作｜linked list：加入、刪除、走訪.json](adv/cpp/02_基本操作｜linked%20list：加入、刪除、走訪.json) | ll_basic | 刪除用 Node** pp 指到「要改的那個指標」（一開始是 &head），找到後 *pp 改成下一個，再 delete |
|  | [03_火車車廂.json](adv/cpp/03_火車車廂.json) | ll1 | 接到最後：pp 從 &head 走到 nullptr 再放新節點；插在 a 後面：找到 a，新節點的 next 是 a 原本的 next；拆掉：跟上一題的刪除一樣 |
| Stack（後進先出） | [04_基本操作｜stack：用 array 自己做.json](adv/cpp/04_基本操作｜stack：用%20array%20自己做.json) | st_array | 用 array 和 top 自己做 stack |
|  | [05_基本操作｜stack：用函式庫 stack.json](adv/cpp/05_基本操作｜stack：用函式庫%20stack.json) | st_basic | 用函式庫的 stack：push、pop、top()、empty() |
|  | [06_瀏覽器的上一頁.json](adv/cpp/06_瀏覽器的上一頁.json) | st1 | 打開一頁就 push；上一頁就 pop，再看 top() |
|  | [07_計算機檢查括號.json](adv/cpp/07_計算機檢查括號.json) | st2 | 左括號 push；右括號要跟頂端的左括號配成一對才 pop，最後 stack 要是空的 |
| Queue（先進先出） | [08_基本操作｜queue：用 array 自己做.json](adv/cpp/08_基本操作｜queue：用%20array%20自己做.json) | q_array | 用 array 和 head、tail 自己做 queue |
|  | [09_基本操作｜queue：用函式庫 queue.json](adv/cpp/09_基本操作｜queue：用函式庫%20queue.json) | q_basic | 用函式庫的 queue：push、pop、front()、empty() |
|  | [10_叫號機.json](adv/cpp/10_叫號機.json) | q1 | 來排隊就 push；叫號就輸出 front() 再 pop |
|  | [11_傳炸彈遊戲.json](adv/cpp/11_傳炸彈遊戲.json) | q2 | 傳一次＝把最前面的人移到最後面；傳 k 次後最前面的人出局 |
| 遞迴 | [12_基本操作｜遞迴：階乘.json](adv/cpp/12_基本操作｜遞迴：階乘.json) | r_basic | fact(n)：n 是 0 回傳 1（停下來的情況），不然回傳 n * fact(n - 1) |
|  | [13_兔子一個月一個月變多（費氏數列）.json](adv/cpp/13_兔子一個月一個月變多（費氏數列）.json) | r1 | fib(n)：n 是 1 或 2 回傳 1，不然回傳 fib(n - 1) + fib(n - 2)；calls 是全域變數，一進到 fib 就加 1 |
|  | [14_河內塔.json](adv/cpp/14_河內塔.json) | r2 | hanoi(n, from, to, via)：n - 1 個先搬到 via，n 號盤搬到 to，n - 1 個再從 via 搬到 to；n 是 0 什麼都不做 |
| 樹 | [15_基本操作｜樹：用 array 記上一層.json](adv/cpp/15_基本操作｜樹：用%20array%20記上一層.json) | t_parent | parent 先全部設成 -1；接上去就記 parent[c]；找下一層就從 0 看到 n - 1 |
|  | [16_基本操作｜二元樹：用 array 一層一層存.json](adv/cpp/16_基本操作｜二元樹：用%20array%20一層一層存.json) | t_bin | 位置 i 的左孩子 2*i+1、右孩子 2*i+2，超過 n - 1 就是沒有；上一層 (i-1)/2 |
|  | [17_族譜往上找.json](adv/cpp/17_族譜往上找.json) | t1 | 每個人記上一代是誰，從要查的人一路往上走到 -1 |
| 二元搜尋樹 | [18_基本操作｜二元搜尋樹：放進去、找找看（array）.json](adv/cpp/18_基本操作｜二元搜尋樹：放進去、找找看（array）.json) | t_bst | insert(i, x) 把第 i 個數字放進樹；search(x) 從根往下比，回傳在第幾層（找不到回傳 0） |
|  | [18_基本操作｜二元搜尋樹：放進去、找找看（指標）.json](adv/cpp/18_基本操作｜二元搜尋樹：放進去、找找看（指標）.json) | t_bst | insert(x) 用 Node** pp 從 &root 往下走到 nullptr，再 *pp = new Node；search(x) 用 p 從 root 往下比，回傳在第幾層（找不到回傳 0） |
|  | [19_圖書館找書（vector）.json](adv/cpp/19_圖書館找書（vector）.json) | bst1 | insert(x) 把書放進 vector<Node> tree；search(x) 從根往下比，每比一本就輸出書號，最後輸出找到了或沒有這本書 |
|  | [19_圖書館找書（指標）.json](adv/cpp/19_圖書館找書（指標）.json) | bst1 | insert(x) 把書放進樹；search(x) 用 p 從 root 往下比，每比一本就輸出 p->val，最後輸出找到了或沒有這本書 |
| 樹的走訪（DFS、BFS） | [20_基本操作｜樹的走訪：前序、中序、後序（DFS）（array）.json](adv/cpp/20_基本操作｜樹的走訪：前序、中序、後序（DFS）（array）.json) | t_dfs | insert(i, x) 放進樹；前序、中序、後序各一個函式，參數是第幾個節點，-1 就什麼都不做 |
|  | [20_基本操作｜樹的走訪：前序、中序、後序（DFS）（指標）.json](adv/cpp/20_基本操作｜樹的走訪：前序、中序、後序（DFS）（指標）.json) | t_dfs | insert(x) 放進樹；前序、中序、後序各一個函式，參數是 Node* p，p 是 nullptr 就什麼都不做 |
|  | [21_基本操作｜樹的走訪：一層一層（BFS）（array）.json](adv/cpp/21_基本操作｜樹的走訪：一層一層（BFS）（array）.json) | t_bfs | insert(i, x) 放進樹；bfs() 用 queue 放節點是第幾個：先放根（0），每次拿出最前面的輸出，再把左邊、右邊（不是 -1 的）排進去 |
|  | [21_基本操作｜樹的走訪：一層一層（BFS）（指標）.json](adv/cpp/21_基本操作｜樹的走訪：一層一層（BFS）（指標）.json) | t_bfs | insert(x) 放進樹；bfs() 用 queue<Node*>：先放 root，每次拿出最前面的輸出，再把 left、right（不是 nullptr 的）排進去 |
|  | [22_找書最多要比幾次（vector）.json](adv/cpp/22_找書最多要比幾次（vector）.json) | trav1 | insert(x) 放進 vector<Node> tree；height(i)：i 是 -1 回傳 0，不然回傳左右比較高的加 1 |
|  | [22_找書最多要比幾次（指標）.json](adv/cpp/22_找書最多要比幾次（指標）.json) | trav1 | insert(x) 放進樹；height(p)：p 是 nullptr 回傳 0，不然回傳 p->left、p->right 比較高的加 1 |
|  | [23_每一層有幾本書（vector）.json](adv/cpp/23_每一層有幾本書（vector）.json) | trav2 | insert(x) 放進 vector<Node> tree；countLevels()：queue 放節點是第幾個，每一輪先輸出 queue 裡有幾個（k），再拿出 k 個、把左右排進去 |
|  | [23_每一層有幾本書（指標）.json](adv/cpp/23_每一層有幾本書（指標）.json) | trav2 | insert(x) 放進樹；countLevels()：queue<Node*> 每一輪先輸出有幾個（k），再拿出 k 個、把 left、right 排進去 |
| 圖 | [24_捷運最少坐幾站.json](adv/cpp/24_捷運最少坐幾站.json) | gr1 | BFS：從起點一層一層往外走，dist 記坐幾站到 |
| 排序 | [25_基本操作｜選擇排序：每次挑最小的.json](adv/cpp/25_基本操作｜選擇排序：每次挑最小的.json) | so_sel | 第 i 輪：從 i 往後找最小的位置 m，再把 v[i] 跟 v[m] 交換 |
|  | [26_整理手上的牌.json](adv/cpp/26_整理手上的牌.json) | so1 | 插入排序：從左邊找到第一個比新牌大的位置，插在那裡 |
|  | [27_賽跑排名.json](adv/cpp/27_賽跑排名.json) | so2 | 把（秒數, 座號）放進 vector，由小到大排：秒數一樣就比座號 |
| 搜尋 | [28_電腦猜你的數字.json](adv/cpp/28_電腦猜你的數字.json) | se1 | 二分搜尋：每次猜範圍正中間，太大就把最大改成猜的減 1，太小就把最小改成猜的加 1 |
| 時間複雜度 | [29_數一數：迴圈跑幾次.json](adv/cpp/29_數一數：迴圈跑幾次.json) | c1 | 每跑一次就加 1：一層 n 次、兩層 n × n 次、砍半大約 log₂n 次 |
|  | [30_一個一個找 vs 二分搜尋.json](adv/cpp/30_一個一個找%20vs%20二分搜尋.json) | c2 | 一個一個找：從 1 看到 x；二分搜尋：每看一次範圍少一半 |
| 窮舉 | [31_自動販賣機投幣.json](adv/cpp/31_自動販賣機投幣.json) | b1 | 窮舉 50 元、10 元的枚數，5 元的枚數直接算出來看夠不夠 |
|  | [32_忘記行李箱密碼.json](adv/cpp/32_忘記行李箱密碼.json) | b2 | 三層迴圈，右邊的從左邊的加 1 開始試，加起來是 s 就輸出 |
| 貪心 | [33_收銀機找零.json](adv/cpp/33_收銀機找零.json) | g1 | 貪心：從大的硬幣開始，能找幾個就找幾個 |
|  | [34_社團博覽會.json](adv/cpp/34_社團博覽會.json) | g2 | 貪心：照結束時間，開始時間不早於上一場結束就參加 |
| 動態規劃 | [35_上樓梯.json](adv/cpp/35_上樓梯.json) | d1 | 走到第 i 階 = 從 i - 1 階走 1 階 + 從 i - 2 階走 2 階 |
|  | [36_遊樂場代幣.json](adv/cpp/36_遊樂場代幣.json) | d2 | 湊出 i 點最少幾枚 = 最後一枚是 1、4 或 5 點，三種取最少 |